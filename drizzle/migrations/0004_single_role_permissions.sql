CREATE UNIQUE INDEX IF NOT EXISTS user_roles_one_role_per_user ON public.user_roles(user_id);
REVOKE EXECUTE ON FUNCTION public.has_any_role(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_any_role(uuid) TO authenticated, service_role;