// RLS tests for 0007 (and spot checks for 0002/0003). Simulates Supabase roles.
const U = {
  owner: "00000000-0000-0000-0000-00000000000a",
  agent: "00000000-0000-0000-0000-00000000000b",
  other: "00000000-0000-0000-0000-00000000000c", // agent in a different org
  buyer: "00000000-0000-0000-0000-00000000000d",
};
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("  ✗", m); } };
export default async function (db) {
  await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated, anon;
                 grant execute on all functions in schema public to authenticated, anon;`);
  for (const [k, id] of Object.entries(U)) await db.query("insert into auth.users(id,email) values ($1,$2)", [id, `${k}@x.test`]);
  // Seed as superuser (bypasses RLS like the service role)
  const { rows: [o1] } = await db.query("insert into organizations(name, seat_limit) values ('Triangle Team', 2) returning id");
  const { rows: [o2] } = await db.query("insert into organizations(name) values ('Other Brokerage') returning id");
  await db.query("insert into memberships(org_id,user_id,role) values ($1,$2,'owner'),($1,$3,'agent')", [o1.id, U.owner, U.agent]);
  await db.query("insert into memberships(org_id,user_id,role) values ($1,$2,'owner')", [o2.id, U.other]);
  const { rows: [c1] } = await db.query("insert into clients(org_id,assigned_agent_id,display_name) values ($1,$2,'Rivera') returning id", [o1.id, U.agent]);
  await db.query("insert into client_members(client_id,user_id) values ($1,$2)", [c1.id, U.buyer]);
  await db.query("insert into agent_notes(client_id,author_id,body) values ($1,$2,'pre-approved to 900k')", [c1.id, U.agent]);
  await db.query("insert into client_profiles(client_id,version,criteria,updated_by) values ($1,1,'{}',$2)", [c1.id, U.agent]);
  await db.query("insert into agent_pages(slug,user_id,display_name,enabled) values ('jane-agent',$1,'Jane',true),('hidden-page',$2,'Hid',false)", [U.agent, U.other]);
  await db.query("insert into leads(agent_user_id,name,email,consent_contact,consent_text) values ($1,'Lead','l@x.test',true,'I agree')", [U.agent]);

  const as = async (user, sql, params = []) => {
    await db.exec(user ? `set role authenticated; set request.jwt.sub = '${user}';` : `set role anon; set request.jwt.sub = '';`);
    try { return await db.query(sql, params); } finally { await db.exec("reset role; reset request.jwt.sub;"); }
  };
  const tryAs = async (...a) => { try { await as(...a); return null; } catch (e) { return e.message; } };

  // Client visibility
  ok((await as(U.agent, "select * from clients")).rows.length === 1, "assigned agent sees client");
  ok((await as(U.owner, "select * from clients")).rows.length === 1, "org owner sees client");
  ok((await as(U.buyer, "select * from clients")).rows.length === 1, "client member sees own client");
  ok((await as(U.other, "select * from clients")).rows.length === 0, "other brokerage sees nothing (cross-tenant)");
  // Private notes never to clients
  ok((await as(U.agent, "select * from agent_notes")).rows.length === 1, "agent reads notes");
  ok((await as(U.buyer, "select * from agent_notes")).rows.length === 0, "client member can't read private notes");
  ok((await as(U.other, "select * from agent_notes")).rows.length === 0, "other org can't read notes");
  ok(!!(await tryAs(U.buyer, "insert into agent_notes(client_id,author_id,body) values ($1,$2,'x')", [c1.id, U.buyer])), "client can't write private notes");
  // Profiles: buyer can add a revision as themselves, not as someone else
  ok(!(await tryAs(U.buyer, "insert into client_profiles(client_id,version,criteria,updated_by) values ($1,2,'{}',$2)", [c1.id, U.buyer])), "buyer adds own profile revision");
  ok(!!(await tryAs(U.buyer, "insert into client_profiles(client_id,version,criteria,updated_by) values ($1,3,'{}',$2)", [c1.id, U.agent])), "buyer can't impersonate updated_by");
  ok(!!(await tryAs(U.other, "insert into client_profiles(client_id,version,criteria,updated_by) values ($1,4,'{}',$2)", [c1.id, U.other])), "other org can't edit profile");
  // Client creation scoped to own org
  ok(!(await tryAs(U.agent, "insert into clients(org_id,assigned_agent_id,display_name) values ($1,$2,'New')", [o1.id, U.agent])), "agent creates own client");
  ok(!!(await tryAs(U.agent, "insert into clients(org_id,assigned_agent_id,display_name) values ($1,$2,'X')", [o2.id, U.agent])), "agent can't create in another org");
  ok(!!(await tryAs(U.agent, "insert into clients(org_id,assigned_agent_id,display_name) values ($1,$2,'X')", [o1.id, U.owner])), "agent can't assign to someone else");
  // Memberships: agent can't add seats; owner can until the limit
  ok(!!(await tryAs(U.agent, "insert into memberships(org_id,user_id,role) values ($1,$2,'agent')", [o1.id, U.buyer])), "agent can't manage seats");
  const seat = await tryAs(U.owner, "insert into memberships(org_id,user_id,role) values ($1,$2,'agent')", [o1.id, U.buyer]);
  ok(seat && /Seat limit/.test(seat), "seat limit enforced (2 of 2 used)");
  // Agent pages + leads
  ok((await as(null, "select slug from agent_pages")).rows.map((r) => r.slug).join() === "jane-agent", "anon reads only enabled pages");
  ok(!!(await tryAs(null, "insert into leads(agent_user_id,name,email,consent_contact,consent_text) values ($1,'Spam','s@x.test',true,'x')", [U.agent])), "anon can't insert leads directly");
  ok((await as(U.agent, "select * from leads")).rows.length === 1, "agent reads own leads");
  ok((await as(U.other, "select * from leads")).rows.length === 0, "other agent can't read leads");
  let consentErr = null;
  try { await db.query("insert into leads(agent_user_id,name,email,consent_contact,consent_text) values ($1,'N','n@x.test',false,'x')", [U.agent]); } catch (e) { consentErr = e.message; }
  ok(!!consentErr, "lead without consent rejected by constraint");
  // Existing tables spot check
  await db.query("insert into user_state(user_id,state) values ($1,'{}'),($2,'{}')", [U.agent, U.buyer]);
  ok((await as(U.agent, "select * from user_state")).rows.length === 1, "user_state: own row only");
  await db.query("insert into subscriptions(user_id,plan,status) values ($1,'pro','active')", [U.agent]);
  ok((await as(U.buyer, "select * from subscriptions")).rows.length === 0, "subscriptions: can't read others'");
  ok(!!(await tryAs(U.agent, "update subscriptions set plan='team' where user_id=$1", [U.agent])) || (await as(U.agent, "select plan from subscriptions")).rows[0].plan === "pro", "subscriptions: user can't self-grant a plan");

  console.log(`RLS tests: ${pass} passed, ${fail} failed`);
  if (fail) process.exitCode = 1;
}
