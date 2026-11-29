import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const usuarioRe = /^([a-z0-9._-]{3,30}|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})$/;
const pinSchema = z.string().regex(/^\d{6}$/, "El PIN debe tener 6 dígitos");
const emailDe = (u: string) => (u.includes("@") ? u : `${u}@estadero.local`);

async function derivar(pin: string) {
  const pepper = process.env["PIN_PEPPER"];
  if (!pepper) throw new Error("Falta configuración del servidor");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(pin));
  return "p_" + Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function asegurarAdmin(supabase: SupabaseClient<Database>, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error || !data) throw new Error("Solo el dueño puede gestionar usuarios");
}

async function crear(nombre: string, usuario: string, pin: string, rol: "admin" | "staff") {
  const sb = await admin();
  const { data, error } = await sb.auth.admin.createUser({
    email: emailDe(usuario),
    password: await derivar(pin),
    email_confirm: true,
    user_metadata: { nombre },
  });
  if (error || !data.user) {
    const msg = error?.message ?? "";
    if (/already|registered|exists/i.test(msg)) throw new Error("Ese usuario ya existe");
    if (/pwned|leak|weak/i.test(msg)) throw new Error("PIN demasiado común, elige otro");
    throw new Error("No se pudo crear el usuario");
  }
  const { error: perfilError } = await sb.from("profiles").upsert({
    id: data.user.id,
    usuario: usuario.trim().toLowerCase(),
    nombre: nombre.trim(),
    activo: true,
  });
  if (perfilError) {
    await sb.auth.admin.deleteUser(data.user.id);
    throw new Error("No se pudo guardar el perfil");
  }
  const { error: rolError } = await sb.from("user_roles").upsert({ user_id: data.user.id, role: rol }, { onConflict: "user_id" });
  if (rolError) {
    await sb.auth.admin.deleteUser(data.user.id);
    throw new Error("No se pudo asignar el rol");
  }
  return data.user.id;
}

const nuevoSchema = z.object({
  nombre: z.string().trim().min(1).max(60),
  usuario: z.string().trim().toLowerCase().regex(usuarioRe, "Usuario: 3-30 letras/números"),
  pin: pinSchema,
});

export const listarUsuarios = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await asegurarAdmin(context.supabase, context.userId);
    const sb = await admin();
    const [{ data: perfiles, error: perfilError }, { data: roles, error: rolError }] = await Promise.all([
      sb.from("profiles").select("id,usuario,nombre,activo,created_at").order("created_at"),
      sb.from("user_roles").select("user_id,role"),
    ]);
    if (perfilError || rolError) throw new Error("No se pudo consultar el personal");
    return (perfiles ?? []).map((p) => ({
      ...p,
      rol: (roles ?? []).some((r) => r.user_id === p.id && r.role === "admin") ? ("admin" as const) : ("staff" as const),
    }));
  });

export const crearUsuario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => nuevoSchema.extend({ rol: z.enum(["admin", "staff"]) }).parse(d))
  .handler(async ({ data, context }) => {
    await asegurarAdmin(context.supabase, context.userId);
    await crear(data.nombre, data.usuario, data.pin, data.rol);
    return { ok: true };
  });

export const editarUsuario = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      id: z.string().uuid(),
      nombre: z.string().trim().min(1).max(60),
      rol: z.enum(["admin", "staff"]),
      activo: z.boolean(),
      pin: pinSchema.optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await asegurarAdmin(context.supabase, context.userId);
    const propio = data.id === context.userId;
    if (propio && (!data.activo || data.rol !== "admin")) throw new Error("No puedes quitarte el acceso de dueño");
    const sb = await admin();
    const attrs: Record<string, unknown> = { ban_duration: data.activo ? "none" : "876000h" };
    if (data.pin) attrs["password"] = await derivar(data.pin);
    const { error } = await sb.auth.admin.updateUserById(data.id, attrs);
    if (error) {
      if (/pwned|leak|weak/i.test(error.message)) throw new Error("PIN demasiado común, elige otro");
      throw new Error("No se pudo actualizar el usuario");
    }
    const { error: perfilError } = await sb.from("profiles").update({ nombre: data.nombre, activo: data.activo }).eq("id", data.id);
    if (perfilError) throw new Error("No se pudo actualizar el perfil");
    const { error: rolError } = await sb.from("user_roles").upsert({ user_id: data.id, role: data.rol }, { onConflict: "user_id" });
    if (rolError) throw new Error("No se pudo actualizar el rol");
    return { ok: true };
  });

export const ingresar = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ usuario: z.string().trim().toLowerCase().regex(usuarioRe), pin: pinSchema }).parse(d),
  )
  .handler(async ({ data }) => {
    const { createClient } = await import("@supabase/supabase-js");
    const url = process.env["SUPABASE_URL"]?.trim();
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]?.trim();
    if (!url || !key) throw new Error("Falta configuración del servidor");

    const sb = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });
    const { data: s, error } = await sb.auth.signInWithPassword({
      email: emailDe(data.usuario),
      password: await derivar(data.pin),
    });
    if (error || !s.session) throw new Error("Usuario o PIN incorrecto, o usuario inactivo");
    return { access_token: s.session.access_token, refresh_token: s.session.refresh_token };
  });
