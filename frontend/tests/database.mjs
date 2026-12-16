import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
const a = crypto.randomUUID(),
  b = crypto.randomUUID(),
  child = crypto.randomUUID();
await db.exec(`create role anon; create role authenticated; create role service_role;
 create schema auth; create table auth.users(id uuid primary key); insert into auth.users values ('${a}'),('${b}');
 create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;
 create schema storage; create table storage.buckets (id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
 create table storage.objects (name text,bucket_id text); alter table storage.objects enable row level security;
 create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
 grant usage on schema auth,storage to authenticated;grant select,delete on storage.objects to authenticated;`);
for (const file of [
  ...readdirSync("../supabase/migrations")
    .filter((file) => /^\d+_\w+\.sql$/.test(file))
    .sort()
    .map((file) => "migrations/" + file),
  ...(process.argv.includes("--seed") ? ["seed.sql"] : []),
])
  await db.exec(readFileSync("../supabase/" + file, "utf8"));
const count = async (table) =>
  (await db.query("select count(*)::int n from " + table)).rows[0].n;
const asUser = (id) =>
  db.exec("set role authenticated;set app.uid='" + id + "'");
await db.exec(
  `insert into storage.objects values ('${a}/file.jpg','food-scans')`,
);
await asUser(a);
await db.exec(`insert into profiles(id,name,age_group) values ('${a}','A','adult');
 insert into family_profiles(id,name,age_group,guardian_confirmed) values ('${child}','B','child',true);
 insert into meal_logs(title,details) values ('Lunch','{"items":[{"name":"Dal","grams":100}]}');
 insert into food_scans(title,details) values ('Scan','{"items":[{"name":"Apple","grams":50}]}');
 insert into hydration_logs(title,details,family_id) values ('Water','{"ml":200}','${child}');`);
assert.equal(await count("meal_items"), 1);
await assert.rejects(
  db.exec(
    `update meal_logs set details='{"items":[{"name":"x","grams":-10}]}'`,
  ),
);
assert.equal(await count("meal_items"), 1);
await db.exec(
  `update meal_logs set details='{"items":[{"name":"Dal","grams":80},{"name":"Rice","grams":140}]}'`,
);
assert.equal(await count("meal_items"), 2);
assert.equal(await count("storage.objects"), 1);
await asUser(b);
await db.exec(
  `insert into profiles(id,name,age_group) values ('${b}','B','adult')`,
);
for (const table of [
  "storage.objects",
  "food_scans",
  "scan_items",
  "meal_logs",
  "meal_items",
  "hydration_logs",
  "family_profiles",
])
  assert.equal(await count(table), 0, table);
await assert.rejects(
  db.exec(
    `insert into hydration_logs(title,details,family_id) values ('Water','{"ml":10}','${child}')`,
  ),
);
await assert.rejects(
  db.exec(
    `insert into family_memberships(owner_id,family_id,member_id) values ('${a}','${child}','${b}')`,
  ),
);
await asUser(a);
await db.exec(
  `insert into family_memberships(family_id,member_id) values ('${child}','${b}')`,
);
await db.exec(
  `insert into meal_logs(title,details,family_id) values ('Dinner','{"items":[{"name":"Rice","grams":130}]}','${child}')`,
);
await db.exec("delete from meal_items");
assert.equal(await count("meal_items"), 3);
await asUser(b);
assert.equal(await count("hydration_logs"), 1);
assert.equal(await count("meal_logs"), 1);
assert.equal(await count("meal_items"), 1);
await db.exec(
  "update meal_logs set title='Lunch';delete from meal_items;delete from meal_logs;delete from family_memberships",
);
assert.equal(await count("family_memberships"), 1);
assert.equal(
  (await db.query("select title from meal_logs")).rows[0].title,
  "Dinner",
);
assert.equal(await count("meal_items"), 1);
await db.exec("delete from hydration_logs;delete from storage.objects");
await asUser(a);
assert.equal(await count("hydration_logs"), 1);
assert.equal(await count("storage.objects"), 1);
await db.exec(
  "delete from storage.objects;reset role;delete from auth.users where id='" +
    a +
    "'",
);
for (const table of [
  "storage.objects",
  "meal_items",
  "food_scans",
  "family_profiles",
  "hydration_logs",
])
  assert.equal(await count(table), 0);
await db.close();
console.log(
  "Passed: PostgreSQL migrations, ownership, family sharing, private storage policies, atomic portion edits, deletion cascade",
);
