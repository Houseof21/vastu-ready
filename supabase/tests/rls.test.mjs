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
  await sharedWorkspaceTests(db, ok, U, as, tryAs);
  await builderTests(db, ok, U, as, tryAs);
  await planTests(db, ok, U, as, tryAs);
  await pushTests(db, ok, U, as, tryAs);
  console.log(`RLS tests: ${pass} passed, ${fail} failed`);
  if (fail) process.exitCode = 1;
}

// ---- 0008 RPC tests -------------------------------------------------------------
export async function rpcTests(db, ok, U, as, tryAs) {
  const fresh = "00000000-0000-0000-0000-0000000000e1";
  const joiner = "00000000-0000-0000-0000-0000000000e2";
  for (const id of [fresh, joiner]) await db.query("insert into auth.users(id,email) values ($1,$2)", [id, `${id.slice(-2)}@x.test`]);
  const org = (await as(fresh, "select public.create_organization('Fresh Team', 2) as id")).rows[0].id;
  // Seats come from billing (0016): grant a second seat server-side, as the webhook would.
  await db.query("update organizations set seat_limit = 2 where id=$1", [org]);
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

// ---- 0010 shared workspace tests ---------------------------------------------------
export async function sharedWorkspaceTests(db, ok, U, as, tryAs) {
  const { rows: [c] } = await db.query("select id from clients where display_name='Rivera'");
  const cid = c.id;
  const ev = async () => (await db.query("select id, type from workspace_events where client_id=$1 order by at, id", [cid])).rows;
  // Sources follow who added the home; buyers can't pose as the agent.
  ok((await db.query("select source from client_homes where client_id=$1 and property_id='p-1'", [cid])).rows[0]?.source === "agent", "home source: agent (backfilled/derived)");
  ok((await db.query("select source from client_homes where client_id=$1 and property_id='p-2'", [cid])).rows[0]?.source === "buyer", "home source: buyer");
  ok(!!(await tryAs(U.buyer, "insert into client_homes(client_id,property_id,added_by,source) values ($1,'p-9',$2,'agent')", [cid, U.buyer])), "buyer can't add as agent");
  ok(!!(await tryAs(U.buyer, "insert into client_homes(client_id,property_id,added_by,source) values ($1,'p-9',$2,'system')", [cid, U.buyer])), "buyer can't add system suggestions");
  ok(!(await tryAs(U.buyer, "insert into client_homes(client_id,property_id,added_by,external_address,external_url) values ($1,'ext:12 oak st',$2,'12 Oak St','https://example.com/x')", [cid, U.buyer])), "buyer adds an external home by address + link");
  ok(!!(await tryAs(U.buyer, "insert into client_homes(client_id,property_id,added_by,external_url) values ($1,'ext:bad',$2,'javascript:alert(1)')", [cid, U.buyer])), "non-http links rejected");
  ok(!!(await tryAs(U.buyer, "insert into client_homes(client_id,property_id,added_by) values ($1,'p-2',$2)", [cid, U.buyer])), "duplicate home rejected (one row per listing)");
  ok((await ev()).some((e) => e.id === "added:ext:12 oak st" && e.type === "home_added"), "home_added event logged by trigger");
  // Ratings: own row only, edits update one event, clear removes it.
  ok(!(await tryAs(U.buyer, "insert into client_ratings(client_id,property_id,user_id,rating) values ($1,'p-1',$2,4)", [cid, U.buyer])), "buyer rates 4/5");
  ok(!!(await tryAs(U.buyer, "insert into client_ratings(client_id,property_id,user_id,rating) values ($1,'p-1',$2,5)", [cid, U.agent])), "buyer can't rate as agent");
  ok(!!(await tryAs(U.buyer, "insert into client_ratings(client_id,property_id,user_id,rating) values ($1,'p-2',$2,6)", [cid, U.buyer])), "rating must be 1–5");
  ok(!(await tryAs(U.agent, "insert into client_ratings(client_id,property_id,user_id,rating) values ($1,'p-1',$2,3)", [cid, U.agent])), "agent rates separately");
  await as(U.buyer, "update client_ratings set rating=5 where client_id=$1 and user_id=$2", [cid, U.buyer]);
  await as(U.buyer, "update client_ratings set rating=4 where client_id=$1 and user_id=$2", [cid, U.buyer]);
  ok((await ev()).filter((e) => e.type === "rated").length === 2, "rating edits don't add events (one per person)");
  ok((await as(U.buyer, "select * from client_ratings where client_id=$1", [cid])).rows.length === 2, "both ratings visible to the buyer (no single hidden score)");
  await as(U.agent, "update client_ratings set rating=1 where user_id=$1", [U.buyer]);
  ok((await db.query("select rating from client_ratings where user_id=$1", [U.buyer])).rows[0].rating === 4, "agent can't change the buyer's rating");
  ok((await as(U.other, "select * from client_ratings")).rows.length === 0, "outsider can't read ratings");
  // Decisions: shortlist, pass, undo.
  await as(U.buyer, "update client_reactions set reaction='shortlist', pass_reasons='{}' where client_id=$1 and user_id=$2", [cid, U.buyer]);
  ok((await db.query("select reaction from client_reactions where user_id=$1", [U.buyer])).rows[0].reaction === "shortlist", "buyer shortlists");
  ok(!(await tryAs(U.buyer, "delete from client_reactions where client_id=$1 and user_id=$2", [cid, U.buyer])), "buyer undoes a decision");
  ok(!(await ev()).some((e) => e.id === `decided:p-1:${U.buyer}`), "undo removes the decision event");
  // Comments: replies, own edits only, soft delete.
  const { rows: [root] } = await as(U.buyer, "insert into client_comments(client_id,property_id,author_id,body) values ($1,'p-1',$2,'Is the yard fenced?') returning id", [cid, U.buyer]);
  ok(!(await tryAs(U.agent, "insert into client_comments(client_id,property_id,author_id,body,parent_id) values ($1,'p-1',$2,'Checking',$3)", [cid, U.agent, root.id])), "agent replies in the thread");
  ok(!!(await tryAs(U.agent, "insert into client_comments(client_id,property_id,author_id,body,parent_id) values ($1,'p-2',$2,'x',$3)", [cid, U.agent, root.id])), "reply must be on the same home");
  await as(U.agent, "update client_comments set body='edited by agent' where id=$1", [root.id]);
  ok((await db.query("select body from client_comments where id=$1", [root.id])).rows[0].body === "Is the yard fenced?", "can't edit someone else's message");
  ok(!(await tryAs(U.buyer, "update client_comments set body='Is the back yard fenced?', edited_at=now() where id=$1", [root.id])), "author edits own message");
  ok(!!(await tryAs(U.buyer, "update client_comments set author_id=$2 where id=$1", [root.id, U.agent])), "author can't reassign a message");
  ok(!(await tryAs(U.buyer, "update client_comments set body='', deleted_at=now() where id=$1", [root.id])), "author deletes own message (soft)");
  ok(!!(await tryAs(U.buyer, "update client_comments set body='back', deleted_at=null where id=$1", [root.id])), "deleted messages stay deleted");
  ok((await ev()).some((e) => e.type === "replied"), "reply event logged");
  // Tours: suggested vs requested, scheduled needs a time, cancel is audited.
  ok(!!(await tryAs(U.buyer, "insert into client_tours(client_id,property_id,requested_by,status) values ($1,'p-2',$2,'suggested')", [cid, U.buyer])), "buyer can't create an agent suggestion");
  ok(!!(await tryAs(U.buyer, "insert into client_tours(client_id,property_id,requested_by,scheduled_for) values ($1,'p-2',$2,now())", [cid, U.buyer])), "a request can't carry a booked time");
  const { rows: [t] } = await as(U.buyer, "insert into client_tours(client_id,property_id,requested_by,preferred_times) values ($1,'p-2',$2,'Sat morning') returning id", [cid, U.buyer]);
  ok(!!(await tryAs(U.agent, "update client_tours set status='scheduled' where id=$1", [t.id])), "scheduled requires a confirmed time");
  ok(!(await tryAs(U.agent, "update client_tours set status='scheduled', scheduled_for='2027-01-09 10:00-05' where id=$1", [t.id])), "agent schedules with a time");
  await as(U.buyer, "update client_tours set status='completed' where id=$1", [t.id]);
  ok((await db.query("select status from client_tours where id=$1", [t.id])).rows[0].status === "scheduled", "buyer can't mark a tour done");
  ok(!!(await tryAs(U.other, "select public.cancel_tour($1)", [t.id])), "outsider can't cancel");
  ok(!(await tryAs(U.buyer, "select public.cancel_tour($1, 'Found another home')", [t.id])), "buyer cancels via RPC");
  const hist = (await as(U.buyer, "select to_status, note from client_tour_events where tour_id=$1 order by id", [t.id])).rows;
  ok(hist.map((h) => h.to_status).join() === "requested,scheduled,cancelled" && hist[2].note === "Found another home", "tour history audited with reason");
  ok(!!(await tryAs(U.buyer, "insert into client_tour_events(tour_id,client_id,to_status) values ($1,$2,'scheduled')", [t.id, cid])), "tour history can't be forged");
  // Events can't be forged or erased by users.
  ok(!!(await tryAs(U.buyer, "insert into workspace_events(client_id,id,type) values ($1,'x','home_added')", [cid])), "events can't be inserted directly");
  await as(U.buyer, "delete from workspace_events where client_id=$1", [cid]);
  ok((await ev()).length > 0, "events can't be deleted by users");
  ok((await as(U.other, "select * from workspace_events")).rows.length === 0, "outsider can't read activity");
  ok(!!(await tryAs(U.buyer, "select public.ws_trg_events()")), "event writer can't be called directly");
  // Agent-private assessment.
  ok(!(await tryAs(U.agent, "insert into client_home_assessments(client_id,property_id,rating,note) values ($1,'p-1',2,'Overpriced')", [cid])), "agent writes a private assessment");
  ok((await as(U.buyer, "select * from client_home_assessments")).rows.length === 0, "buyer can't read private assessments");
  ok(!!(await tryAs(U.buyer, "insert into client_home_assessments(client_id,property_id,note) values ($1,'p-2','x')", [cid])), "buyer can't write assessments");
  // Archive is agent-side only.
  await as(U.buyer, "update client_homes set archived_at=now() where client_id=$1", [cid]);
  ok((await db.query("select count(*)::int n from client_homes where client_id=$1 and archived_at is not null", [cid])).rows[0].n === 0, "buyer can't archive");
  await as(U.agent, "update client_homes set archived_at=now() where client_id=$1 and property_id='p-1'", [cid]);
  ok((await ev()).some((e) => e.id === "archive:p-1" && e.type === "archived"), "agent archives; event logged");
  // Read state & prefs: own rows only, email off by default.
  ok(!(await tryAs(U.buyer, "insert into notification_reads(user_id,client_id,scope) values ($1,$2,'p-1')", [U.buyer, cid])), "buyer marks a thread read");
  ok(!!(await tryAs(U.buyer, "insert into notification_reads(user_id,client_id,scope) values ($1,$2,'all')", [U.agent, cid])), "can't write someone else's read state");
  ok(!!(await tryAs(U.other, "insert into notification_reads(user_id,client_id,scope) values ($1,$2,'all')", [U.other, cid])), "outsider can't attach read state to a client");
  ok((await as(U.agent, "select * from notification_reads")).rows.length === 0, "read state is private per user");
  await as(U.buyer, "insert into notification_prefs(user_id,client_id) values ($1,$2)", [U.buyer, cid]);
  ok((await as(U.buyer, "select email from notification_prefs")).rows[0]?.email === false, "email notifications off by default");
  // 0011: digest log is service-role only.
  await db.query("insert into workspace_digest_log(user_id,client_id,last_event_at) values ($1,$2,now())", [U.buyer, cid]);
  ok((await as(U.buyer, "select * from workspace_digest_log")).rows.length === 0, "digest log hidden from users");
  ok(!!(await tryAs(U.buyer, "insert into workspace_digest_log(user_id,client_id,last_event_at) values ($1,$2,now())", [U.agent, cid])), "users can't write the digest log");
}

// ---- 0012 builder inventory ---------------------------------------------------------
export async function builderTests(db, ok, U, as, tryAs) {
  const { rows: [c] } = await db.query("select org_id from clients where display_name='Rivera'");
  const org = c.org_id;
  ok(!(await tryAs(U.agent, "insert into builder_inventories(org_id,source_label,plans_csv,lots_csv,imported_by) values ($1,'Builder CSV','a','b',$2)", [org, U.agent])), "team member imports builder inventory");
  ok(!!(await tryAs(U.agent, "insert into builder_inventories(org_id,source_label,plans_csv,lots_csv,imported_by) values ($1,'x','a','b',$2)", [org, U.owner])), "can't import as someone else");
  ok(!!(await tryAs(U.other, "insert into builder_inventories(org_id,source_label,plans_csv,lots_csv,imported_by) values ($1,'x','a','b',$2)", [org, U.other])), "outsider can't import into a team");
  ok((await as(U.other, "select * from builder_inventories")).rows.length === 0, "outsider can't read team inventory");
  ok((await as(U.buyer, "select * from builder_inventories")).rows.length === 0, "client members can't read builder inventory");
  await as(U.agent, "delete from builder_inventories where org_id=$1", [org]);
  ok((await db.query("select count(*)::int n from builder_inventories")).rows[0].n === 1, "agents can't delete inventory");
  await as(U.owner, "delete from builder_inventories where org_id=$1", [org]);
  ok((await db.query("select count(*)::int n from builder_inventories")).rows[0].n === 0, "owner removes inventory");
  // 0013 embed domains
  await as(U.other, "update agent_pages set embed_domains='{evil.com}' where slug='jane-agent'");
  ok((await db.query("select embed_domains from agent_pages where slug='jane-agent'")).rows[0].embed_domains.length === 0, "only the page owner sets embed domains");
  ok(!(await tryAs(U.agent, "update agent_pages set embed_domains='{janerealty.com}' where slug='jane-agent'")), "owner sets embed domains");
  ok((await as(null, "select embed_domains from agent_pages where slug='jane-agent'")).rows[0]?.embed_domains[0] === "janerealty.com", "embed domains readable for enabled pages (needed to set frame headers)");
}

// ---- 0016 plans, seats and the Starter cap ------------------------------------------
export async function planTests(db, ok, U, as, tryAs) {
  const payer = "00000000-0000-0000-0000-0000000000f1";
  const mate = "00000000-0000-0000-0000-0000000000f2";
  const solo = "00000000-0000-0000-0000-0000000000f3";
  for (const [id, e] of [[payer, "payer"], [mate, "mate"], [solo, "solo"]]) await db.query("insert into auth.users(id,email) values ($1,$2)", [id, `${e}@x.test`]);

  // New teams start at one seat whatever the caller asks for.
  const { rows: [{ create_organization: org }] } = await as(payer, "select create_organization('Payer Team', 400)");
  ok((await db.query("select seat_limit from organizations where id=$1", [org])).rows[0].seat_limit === 1, "new team starts with 1 seat (can't self-grant 400)");
  // Owners can rename but can't raise seats themselves.
  ok(!(await tryAs(payer, "update organizations set name='Renamed' where id=$1", [org])), "owner can rename team");
  const raise = await tryAs(payer, "update organizations set seat_limit=50 where id=$1", [org]);
  ok(raise && /billing/.test(raise), "owner can't raise seat limit directly");

  // Stripe webhook (service role) writes a 7-seat Team subscription, then applies seats.
  await db.query("insert into subscriptions(user_id,plan,status,seats) values ($1,'team','active',7)", [payer]);
  await db.query("select apply_subscription_seats($1)", [payer]);
  ok((await db.query("select seat_limit from organizations where id=$1", [org])).rows[0].seat_limit === 7, "paid Team seats become the team's seat limit");
  ok((await db.query("select org_id from subscriptions where user_id=$1", [payer])).rows[0].org_id === org, "Team subscription linked to the payer's team");
  ok(!!(await tryAs(solo, "select apply_subscription_seats($1)", [payer])), "users can't run the seat sync for someone else");
  ok(!(await tryAs(payer, "select claim_team_seats()")), "owner can re-apply own seats");

  // A teammate can read the team's subscription (to inherit access) but nobody else can.
  await db.query("insert into memberships(org_id,user_id,role) values ($1,$2,'agent')", [org, mate]);
  ok((await as(mate, "select plan from subscriptions")).rows.map((r) => r.plan).join() === "team", "teammate reads team subscription");
  ok((await as(solo, "select plan from subscriptions")).rows.length === 0, "outsider can't read team subscription");
  ok(!!(await tryAs(mate, "update subscriptions set seats=500 where user_id=$1", [payer])) || (await db.query("select seats from subscriptions where user_id=$1", [payer])).rows[0].seats === 7, "teammate can't change seats");

  // Downgrade to Pro releases the link and the extra seats; existing members stay.
  await db.query("update subscriptions set plan='pro', seats=1 where user_id=$1", [payer]);
  await db.query("select apply_subscription_seats($1)", [payer]);
  ok((await db.query("select seat_limit from organizations where id=$1", [org])).rows[0].seat_limit === 1, "downgrade returns team to 1 seat");
  ok((await as(mate, "select plan from subscriptions")).rows.length === 0, "teammate no longer sees (or inherits) a Pro plan");
  ok((await db.query("select count(*)::int n from memberships where org_id=$1 and status='active'", [org])).rows[0].n === 2, "existing members kept after downgrade");

  // Starter: 15 active clients per agent; closed/archived don't count.
  const { rows: [{ create_organization: sorg }] } = await as(solo, "select create_organization('Solo', 1)");
  await db.query("insert into subscriptions(user_id,plan,status) values ($1,'starter','active')", [solo]);
  for (let i = 0; i < 15; i++) await as(solo, "insert into clients(org_id,assigned_agent_id,display_name,stage) values ($1,$2,$3,'active')", [sorg, solo, `C${i}`]);
  const capped = await tryAs(solo, "insert into clients(org_id,assigned_agent_id,display_name,stage) values ($1,$2,'C16','active')", [sorg, solo]);
  ok(capped && /Starter includes up to 15/.test(capped), "Starter blocks the 16th active client");
  ok(!(await tryAs(solo, "insert into clients(org_id,assigned_agent_id,display_name,stage) values ($1,$2,'Old','closed')", [sorg, solo])), "closed clients don't count toward the cap");
  const reopen = await tryAs(solo, "update clients set stage='active' where display_name='Old' and org_id=$1", [sorg]);
  ok(reopen && /Starter/.test(reopen), "reopening a closed client over the cap is blocked");
  await as(solo, "update clients set stage='archived' where display_name='C0' and org_id=$1", [sorg]);
  ok(!(await tryAs(solo, "insert into clients(org_id,assigned_agent_id,display_name,stage) values ($1,$2,'C16','active')", [sorg, solo])), "archiving frees a slot");
  ok(!(await tryAs(solo, "update clients set stage='touring' where display_name='C1' and org_id=$1", [sorg])), "moving an active client between stages isn't blocked");
  await db.query("update subscriptions set plan='pro' where user_id=$1", [solo]);
  ok(!(await tryAs(solo, "insert into clients(org_id,assigned_agent_id,display_name,stage) values ($1,$2,'C17','active')", [sorg, solo])), "Pro has no client cap");
  ok(!!(await tryAs(solo, "update subscriptions set plan='brokerage' where user_id=$1", [solo])) || (await db.query("select plan from subscriptions where user_id=$1", [solo])).rows[0].plan === "pro", "user can't self-grant a plan");
}

// ---- 0015 push subscriptions ---------------------------------------------------------
export async function pushTests(db, ok, U, as, tryAs) {
  ok(!(await tryAs(U.buyer, "insert into push_subscriptions(user_id,kind,endpoint,p256dh,auth,platform) values ($1,'web','https://push.example/abc','k','a','web')", [U.buyer])), "user registers a browser for push");
  ok(!!(await tryAs(U.buyer, "insert into push_subscriptions(user_id,kind,token,platform) values ($1,'fcm','tok','ios')", [U.agent])), "can't register a device for someone else");
  ok(!!(await tryAs(U.buyer, "insert into push_subscriptions(user_id,kind,endpoint,p256dh,auth) values ($1,'web','http://insecure','k','a')", [U.buyer])), "push endpoints must be https");
  ok(!!(await tryAs(U.buyer, "insert into push_subscriptions(user_id,kind) values ($1,'fcm')", [U.buyer])), "app devices need a token");
  ok((await as(U.agent, "select * from push_subscriptions")).rows.length === 0, "devices are private to their owner");
  ok((await as(U.buyer, "select * from push_log")).rows.length === 0 && !!(await tryAs(U.buyer, "insert into push_log(client_id,event_id) select id,'x' from clients limit 1")), "push log is server-only");
  await as(U.buyer, "delete from push_subscriptions where user_id=$1", [U.buyer]);
  ok((await db.query("select count(*)::int n from push_subscriptions")).rows[0].n === 0, "user removes their device");
}
