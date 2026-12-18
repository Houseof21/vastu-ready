// RLS tests for 0007 (and spot checks for 0002/0003). Simulates Supabase roles.
const U = {
  owner: "00000000-0000-0000-0000-00000000000a",
  agent: "00000000-0000-0000-0000-00000000000b",
  other: "00000000-0000-0000-0000-00000000000c", // agent in a different org
  buyer: "00000000-0000-0000-0000-00000000000d",
};
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("  ✗", m); } };
export default async function rlsTests(db) {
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

  await rpcTests(db, ok, U, as, tryAs);
  await collabTests(db, ok, U, as, tryAs);
  console.log(`RLS tests: ${pass} passed, ${fail} failed`);
  if (fail) process.exitCode = 1;
}

// ---- 0008 RPC tests -------------------------------------------------------------
export async function rpcTests(db, ok, U, as, tryAs) {
  const fresh = "00000000-0000-0000-0000-0000000000e1";
  const joiner = "00000000-0000-0000-0000-0000000000e2";
  for (const id of [fresh, joiner]) await db.query("insert into auth.users(id,email) values ($1,$2)", [id, `${id.slice(-2)}@x.test`]);
  const org = (await as(fresh, "select public.create_organization('Fresh Team', 2) as id")).rows[0].id;
  ok((await as(fresh, "select role from memberships where org_id=$1", [org])).rows[0]?.role === "owner", "create_organization makes caller owner");
  ok(!!(await tryAs(null, "select public.create_organization('Anon')")), "anon can't create an organization");
  ok(!!(await tryAs(joiner, "select public.create_invite($1, null, 'agent')", [org])), "non-member can't create org invite");
  const token = (await as(fresh, "select public.create_invite($1, null, 'agent', 7) as t", [org])).rows[0].t;
  ok(typeof token === "string" && token.length >= 32, "raw token returned once");
  const stored = (await db.query("select token_hash from invites where org_id=$1", [org])).rows[0].token_hash;
  ok(stored !== token && stored.length === 64, "only the token hash is stored");
  ok((await as(joiner, "select public.accept_invite($1) as r", [token])).rows[0].r === "agent", "invite accepted");
  ok((await as(joiner, "select * from organizations")).rows.some((r) => r.id === org), "joiner now sees the org");
  ok(!!(await tryAs(joiner, "select public.accept_invite($1)", [token])), "invite can't be reused");
  const t2 = (await as(fresh, "select public.create_invite($1, null, 'agent') as t", [org])).rows[0].t;
  const h2 = (await db.query("select token_hash from invites where used_at is null and org_id=$1", [org])).rows[0].token_hash;
  await as(fresh, "select public.revoke_invite($1)", [h2]);
  ok(!!(await tryAs(U.buyer, "select public.accept_invite($1)", [t2])), "revoked invite rejected");
  const cid = (await as(joiner, "select public.create_client_with_profile($1,'New Buyer','{\"rules\":[]}'::jsonb) as id", [org])).rows[0].id;
  ok((await as(joiner, "select version from client_profiles where client_id=$1", [cid])).rows[0]?.version === 1, "client created with profile v1");
  ok((await as(U.other, "select * from clients where id=$1", [cid])).rows.length === 0, "other org can't see the new client");
  const ct = (await as(joiner, "select public.create_invite(null, $1, 'buyer') as t", [cid])).rows[0].t;
  await as(U.buyer, "select public.accept_invite($1)", [ct]);
  ok((await as(U.buyer, "select * from clients where id=$1", [cid])).rows.length === 1, "client invite grants the buyer access");
  ok((await as(U.buyer, "select * from agent_notes where client_id=$1", [cid])).rows.length === 0, "…but never private notes");
}

// ---- 0009 collaboration tests -----------------------------------------------------
export async function collabTests(db, ok, U, as, tryAs) {
  const { rows: [c] } = await db.query("select id from clients where display_name='Rivera'");
  const cid = c.id;
  ok((await as(U.agent, "select public.my_client_role($1) r", [cid])).rows[0].r === "agent", "role: agent");
  ok((await as(U.buyer, "select public.my_client_role($1) r", [cid])).rows[0].r === "member", "role: member");
  ok((await as(U.other, "select public.my_client_role($1) r", [cid])).rows[0].r === null, "role: outsider null");
  ok(!(await tryAs(U.agent, "insert into client_homes(client_id,property_id,added_by) values ($1,'p-1',$2)", [cid, U.agent])), "agent shares a home");
  ok(!(await tryAs(U.buyer, "insert into client_homes(client_id,property_id,added_by) values ($1,'p-2',$2)", [cid, U.buyer])), "buyer adds a home");
  ok(!!(await tryAs(U.buyer, "delete from client_homes where client_id=$1", [cid])) || (await db.query("select count(*)::int n from client_homes where client_id=$1", [cid])).rows[0].n === 2, "buyer can't remove homes");
  ok(!!(await tryAs(U.other, "insert into client_homes(client_id,property_id,added_by) values ($1,'p-3',$2)", [cid, U.other])), "outsider can't add homes");
  ok(!(await tryAs(U.buyer, "insert into client_comments(client_id,property_id,author_id,body) values ($1,'p-1',$2,'love it')", [cid, U.buyer])), "buyer comments");
  ok(!!(await tryAs(U.buyer, "insert into client_comments(client_id,property_id,author_id,body) values ($1,'p-1',$2,'fake')", [cid, U.agent])), "buyer can't comment as agent");
  ok((await as(U.other, "select * from client_comments")).rows.length === 0, "outsider can't read comments");
  ok(!(await tryAs(U.buyer, "insert into client_reactions(client_id,property_id,user_id,reaction,pass_reasons) values ($1,'p-1',$2,'pass','{pool}')", [cid, U.buyer])), "buyer reacts with reasons");
  ok(!!(await tryAs(U.buyer, "insert into client_reactions(client_id,property_id,user_id,reaction) values ($1,'p-1',$2,'love')", [cid, U.agent])), "buyer can't react for someone else");
  ok(!(await tryAs(U.buyer, "insert into client_tours(client_id,property_id,requested_by) values ($1,'p-1',$2)", [cid, U.buyer])), "buyer requests a tour");
  ok(!!(await tryAs(U.buyer, "insert into client_tours(client_id,property_id,requested_by,status) values ($1,'p-1',$2,'confirmed')", [cid, U.buyer])), "buyer can't create a confirmed tour");
  await as(U.buyer, "update client_tours set status='confirmed' where client_id=$1", [cid]);
  ok((await db.query("select status from client_tours where client_id=$1", [cid])).rows[0].status === "requested", "buyer can't confirm a tour");
  await as(U.agent, "update client_tours set status='confirmed' where client_id=$1", [cid]);
  ok((await db.query("select status from client_tours where client_id=$1", [cid])).rows[0].status === "confirmed", "agent confirms a tour");
  ok(!(await tryAs(U.agent, "insert into client_tasks(client_id,title,created_by) values ($1,'Call lender',$2)", [cid, U.agent])), "agent adds task");
  ok((await as(U.buyer, "select * from client_tasks")).rows.length === 0, "buyer can't see agent tasks");
  ok((await as(U.owner, "select * from client_tasks")).rows.length === 1, "org owner sees tasks");
}
