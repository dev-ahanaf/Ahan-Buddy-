-- Ensure schema, table, sequence, and function permissions are explicitly granted
-- for service_role (Edge Functions) and authenticated (browser RLS clients).

grant usage on schema public to anon, authenticated, service_role;

grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.devices to authenticated;
grant select, insert, update, delete on public.device_settings to authenticated;
grant select, insert, update, delete on public.emotion_presets to authenticated;
grant select, insert, update, delete on public.notifications to authenticated;
grant select, insert, update, delete on public.reminders to authenticated;

grant select on public.device_status to authenticated;
grant select on public.command_queue to authenticated;
grant select on public.command_history to authenticated;
grant select on public.firmware_versions to authenticated;

-- Keep sensitive tables strictly inaccessible to anon/authenticated
revoke all on public.device_credentials from anon, authenticated;
revoke all on public.api_rate_limits from anon, authenticated;
grant all privileges on public.device_credentials to service_role;
grant all privileges on public.api_rate_limits to service_role;
