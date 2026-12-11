-- Totals only. No users, IPs, messages or timestamps.
create table if not exists region_stats (
  country text   not null,
  state   text   not null default '',
  chats   bigint not null default 0,
  primary key (country, state)
);
