-- A person can keep an AI key here without anything being asked on it. No turn,
-- picture or group pool uses it, and nothing falls back to it, until they switch
-- it back on. Every key there is stays in use.
alter table public.user_api_keys
  add column if not exists resting boolean not null default false;
