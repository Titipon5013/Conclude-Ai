create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category_id uuid references public.categories (id) on delete set null,
  title text not null,
  file_name text not null,
  file_type text not null check (file_type in ('pdf', 'docx', 'md', 'txt')),
  document_text text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.analyses (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  summary text not null,
  key_points jsonb not null default '[]'::jsonb,
  entities jsonb not null default '[]'::jsonb,
  action_items jsonb not null default '[]'::jsonb,
  risks jsonb not null default '[]'::jsonb,
  open_questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  chat_session_id uuid not null references public.chat_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists documents_user_created_idx
  on public.documents (user_id, created_at desc);
create index if not exists analyses_document_created_idx
  on public.analyses (document_id, created_at desc);
create index if not exists chat_sessions_document_idx
  on public.chat_sessions (document_id);
create index if not exists chat_messages_session_created_idx
  on public.chat_messages (chat_session_id, created_at);

insert into public.categories (name, description)
values
  ('General', 'General purpose document analysis.'),
  ('Legal', 'Contracts, policies, and legal records.'),
  ('Business', 'Business plans, reports, and correspondence.'),
  ('Research', 'Research papers, studies, and technical material.')
on conflict (name) do update
set description = excluded.description;

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.documents enable row level security;
alter table public.analyses enable row level security;
alter table public.chat_sessions enable row level security;
alter table public.chat_messages enable row level security;

grant usage on schema public to anon, authenticated;
grant select on public.categories to anon, authenticated;
grant select, insert, update, delete
  on public.profiles, public.documents, public.analyses,
     public.chat_sessions, public.chat_messages
  to authenticated;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists "categories_read" on public.categories;
create policy "categories_read"
  on public.categories for select to anon, authenticated
  using (true);

drop policy if exists "documents_manage_own" on public.documents;
create policy "documents_manage_own"
  on public.documents for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "analyses_manage_own" on public.analyses;
create policy "analyses_manage_own"
  on public.analyses for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.documents
      where documents.id = analyses.document_id
        and documents.user_id = (select auth.uid())
    )
  );

drop policy if exists "chat_sessions_manage_own" on public.chat_sessions;
create policy "chat_sessions_manage_own"
  on public.chat_sessions for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.documents
      where documents.id = chat_sessions.document_id
        and documents.user_id = (select auth.uid())
    )
  );

drop policy if exists "chat_messages_manage_own" on public.chat_messages;
create policy "chat_messages_manage_own"
  on public.chat_messages for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.chat_sessions
      where chat_sessions.id = chat_messages.chat_session_id
        and chat_sessions.user_id = (select auth.uid())
    )
  );
