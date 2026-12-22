-- An account made for a person by scripts/create-owner.mjs has a password somebody else has seen.
-- Until this column is empty again, the site shows nothing but the form for an own password.
alter table auth.users add column "temporaryPasswordUntil" timestamptz;
comment on column auth.users."temporaryPasswordUntil" is 'The temporary password works until this time. Null once the person has set their own.';
