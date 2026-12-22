"use server";

import { redirect, unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb, isDbConfigured } from "@/lib/db";
import { insertUsedItem, readUsedPhotos } from "@/lib/used-pairs";
import { usedNoteLead } from "@/lib/used-shared";
import {
  adminUsername,
  checkAdminPassword,
  clientIp,
  createSession,
  isReservedUsername,
  destroyOtherSessions,
  destroySession,
  hashPassword,
  rateLimitBlocked,
  rateLimitClear,
  rateLimitHit,
  requireUser,
  verifyPassword,
} from "@/lib/auth";
import {
  MAX_IMPORT_ROWS,
  deleteItem as dbDeleteItem,
  insertImported,
  insertItems,
  parseInventoryCsv,
  sellItem as dbSellItem,
  setItemStatus,
  updateItem as dbUpdateItem,
  itemPrice,
} from "@/lib/reseller";
import {
  SALE_CHANNELS,
  isEmail,
  isValidDate,
  todayBogota,
  type ActionState,
} from "@/lib/reseller-shared";
import { money, parseSizes, readItem, text } from "@/lib/item-form";
import { cleanUsername, usernameError } from "@/lib/username";
import { syncSellerPrice, syncSellerRemovals } from "@/lib/catalog-sync";
import { safeNext } from "@/lib/safe-next";

const MIN = 60 * 1000;
const PANEL = "/revendedores/panel";

/* ---------- Utilidades ---------- */

function refresh() {
  revalidatePath("/revendedores", "layout");
}

/**
 * Tras cargar, borrar, reservar, liberar o vender un par: la página pública queda al día al instante, sin esperar a "Actualizar
 * catálogo" (sale lo que el revendedor ya no tiene, y lo que cargó de un par ya publicado sube en el calendario de llegadas).
 * Si falla no se pierde nada: el cambio sale con la siguiente actualización del catálogo.
 */
async function syncWeb(userId: number): Promise<void> {
  try {
    if (await syncSellerRemovals(userId, Date.now())) revalidatePath("/", "layout");
  } catch (e) {
    console.error("[catalogo] no se pudo dejar la web al día con el stock del revendedor:", e);
  }
}

/* ---------- Cuenta ---------- */

async function registerInner(
  _prev: ActionState,
  fd: FormData
): Promise<ActionState> {
  if (!isDbConfigured()) return { error: "El registro aún no está disponible." };
  if (text(fd, "website", 50) !== "") return { error: "No pudimos crear la cuenta." };

  const username = cleanUsername(String(fd.get("username") ?? ""));
  const displayName = text(fd, "displayName", 40);
  const whatsapp = text(fd, "whatsapp", 20).replace(/[^\d]/g, "");
  const email = text(fd, "email", 120).toLowerCase();
  const password = String(fd.get("password") ?? "");
  const confirm = String(fd.get("confirm") ?? "");

  if (isReservedUsername(username)) return { error: "Ese usuario no está disponible. Prueba con otro." };
  if (!email || !isEmail(email)) return { error: "Escribe un correo válido: lo necesitamos para avisarte de tus pares y ofertas, y para recuperar tu contraseña." };
  const badUser = usernameError(username);
  if (badUser) return { error: badUser };
  if (password.length < 8 || password.length > 100)
    return { error: "La contraseña debe tener al menos 8 caracteres." };
  if (password !== confirm) return { error: "Las contraseñas no coinciden." };
  if (whatsapp && (whatsapp.length < 7 || whatsapp.length > 15))
    return { error: "El número de WhatsApp no parece válido." };

  const ip = await clientIp();
  if (!(await rateLimitHit(`signup:${ip}`, 5, 60 * MIN)))
    return { error: "Demasiados registros desde esta conexión. Intenta más tarde." };

  const db = await getDb();
  // Un correo, una cuenta: así los avisos y los pares que se asignan por correo llegan a la persona correcta.
  const dup = await db.execute({ sql: "SELECT 1 FROM users WHERE LOWER(email) = ? LIMIT 1", args: [email] });
  if (dup.rows.length > 0) return { error: "Ese correo ya tiene una cuenta. Inicia sesión o recupera tu contraseña." };
  const passwordHash = await hashPassword(password);
  let userId: number;
  try {
    const res = await db.execute({
      sql: "INSERT INTO users (username, display_name, whatsapp, email, password_hash, created_at, last_login) VALUES (?, ?, ?, ?, ?, ?, ?)",
      args: [username, displayName || username, whatsapp, email, passwordHash, Date.now(), Date.now()],
    });
    userId = Number(res.lastInsertRowid);
  } catch {
    return { error: "Ese usuario ya existe. Prueba con otro." };
  }
  await createSession(userId);
  redirect(PANEL);
}

async function loginInner(
  _prev: ActionState,
  fd: FormData
): Promise<ActionState> {
  if (!isDbConfigured()) return { error: "El ingreso aún no está disponible." };
  // Se puede entrar con el usuario o con el correo registrado.
  const rawId = String(fd.get("username") ?? "").trim().toLowerCase();
  const byEmail = isEmail(rawId);
  const username = byEmail ? rawId.slice(0, 120) : cleanUsername(rawId);
  const password = String(fd.get("password") ?? "");
  if (!username || !password) return { error: "Escribe tu usuario o correo y tu contraseña." };

  const ip = await clientIp();
  const userKey = `loginfail:${username}`;
  const ipKey = `loginfail:ip:${ip}`;
  if ((await rateLimitBlocked(userKey, 5)) || (await rateLimitBlocked(ipKey, 30)))
    return { error: "Demasiados intentos fallidos. Espera 15 minutos e intenta de nuevo." };

  const db = await getDb();
  const fail = async (): Promise<ActionState> => {
    await rateLimitHit(userKey, 5, 15 * MIN);
    await rateLimitHit(ipKey, 30, 15 * MIN);
    return { error: "Usuario (o correo) o contraseña incorrectos." };
  };

  // Cuenta del dueño: su contraseña vive en variables de entorno, no en la base.
  if (username === adminUsername()) {
    if (!checkAdminPassword(password)) return fail();
    await db.execute({
      sql: `INSERT INTO users (username, display_name, password_hash, role, created_at)
            VALUES (?, 'Pitsneakers', '!', 'admin', ?)
            ON CONFLICT(username) DO UPDATE SET role = 'admin', suspended = 0, password_hash = '!'`,
      args: [username, Date.now()],
    });
    const adm = await db.execute({ sql: "SELECT id FROM users WHERE username = ?", args: [username] });
    await rateLimitClear(userKey);
    await db.execute({ sql: "UPDATE users SET last_login = ? WHERE username = ?", args: [Date.now(), username] });
    await createSession(Number(adm.rows[0].id));
    redirect("/admin");
  }

  let rows = (
    await db.execute({
      sql: "SELECT id, password_hash, suspended, role FROM users WHERE username = ?",
      args: [username],
    })
  ).rows;
  if (rows.length === 0 && byEmail) {
    // Correo registrado: puede haber más de una cuenta con el mismo correo; entra la que coincida con la contraseña.
    rows = (
      await db.execute({
        sql: "SELECT id, password_hash, suspended, role FROM users WHERE email = ? AND role != 'admin' ORDER BY id LIMIT 5",
        args: [username],
      })
    ).rows;
  }
  let row = undefined as (typeof rows)[number] | undefined;
  for (const r of rows) {
    if (await verifyPassword(password, String(r.password_hash))) {
      row = r;
      break;
    }
  }
  // Misma demora aunque la cuenta no exista (no revela si el usuario o el correo están registrados).
  if (rows.length === 0) await verifyPassword(password, null);
  if (!row || row.role === "admin") return fail();
  if (Number(row.suspended) === 1)
    return { error: "Tu cuenta está suspendida. Escríbenos por WhatsApp para resolverlo." };
  await rateLimitClear(userKey);
  await db.execute({ sql: "UPDATE users SET last_login = ? WHERE id = ?", args: [Date.now(), Number(row.id)] });
  await createSession(Number(row.id));
  redirect(safeNext(fd.get("next")) ?? PANEL);
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect("/revendedores");
}

export async function updateProfile(
  _prev: ActionState,
  fd: FormData
): Promise<ActionState> {
  const user = await requireUser();
  const displayName = text(fd, "displayName", 40);
  const whatsapp = text(fd, "whatsapp", 20).replace(/[^\d]/g, "");
  const email = text(fd, "email", 120).toLowerCase();
  if (whatsapp && (whatsapp.length < 7 || whatsapp.length > 15))
    return { error: "El número de WhatsApp no parece válido." };
  if (email && !isEmail(email)) return { error: "El correo no parece válido." };
  const db = await getDb();
  await db.execute({
    sql: "UPDATE users SET display_name = ?, whatsapp = ?, email = ? WHERE id = ?",
    args: [displayName || user.username, whatsapp, email, user.id],
  });
  refresh();
  return { ok: true, message: "Perfil actualizado." };
}

export async function changePassword(
  _prev: ActionState,
  fd: FormData
): Promise<ActionState> {
  const user = await requireUser();
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("next") ?? "");
  const confirm = String(fd.get("confirm") ?? "");
  if (next.length < 8 || next.length > 100)
    return { error: "La nueva contraseña debe tener al menos 8 caracteres." };
  if (next !== confirm) return { error: "Las contraseñas nuevas no coinciden." };

  const key = `pwfail:${user.id}`;
  if (await rateLimitBlocked(key, 5))
    return { error: "Demasiados intentos. Espera 15 minutos." };

  const db = await getDb();
  const res = await db.execute({
    sql: "SELECT password_hash FROM users WHERE id = ?",
    args: [user.id],
  });
  const hash = res.rows[0] ? String(res.rows[0].password_hash) : null;
  if (!(await verifyPassword(current, hash))) {
    await rateLimitHit(key, 5, 15 * MIN);
    return { error: "La contraseña actual no es correcta." };
  }
  await rateLimitClear(key);
  await db.execute({
    sql: "UPDATE users SET password_hash = ? WHERE id = ?",
    args: [await hashPassword(next), user.id],
  });
  await destroyOtherSessions(user.id);
  return { ok: true, message: "Contraseña cambiada. Cerramos tus otras sesiones." };
}

/**
 * Elimina la cuenta del revendedor y todo lo suyo (inventario, avisos, preguntas, ofertas, dispositivos y sesiones).
 * Lo pide la App Store dentro de la propia app. Pide escribir ELIMINAR y la contraseña.
 */
export async function deleteAccount(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  if (user.isAdmin) return { error: "La cuenta del dueño no se elimina desde aquí." };
  if (String(fd.get("confirm") ?? "").trim().toUpperCase() !== "ELIMINAR") return { error: "Escribe ELIMINAR para confirmar." };

  const key = `accdel:${user.id}`;
  if (await rateLimitBlocked(key, 5)) return { error: "Demasiados intentos. Espera 15 minutos." };
  const db = await getDb();
  const res = await db.execute({ sql: "SELECT password_hash FROM users WHERE id = ?", args: [user.id] });
  const hash = res.rows[0] ? String(res.rows[0].password_hash) : null;
  if (!(await verifyPassword(String(fd.get("password") ?? ""), hash))) {
    await rateLimitHit(key, 5, 15 * MIN);
    return { error: "La contraseña no es correcta." };
  }

  await db.batch(
    [
      "DELETE FROM sessions WHERE user_id = ?",
      "DELETE FROM items WHERE user_id = ?",
      "DELETE FROM removed_pairs WHERE user_id = ?",
      "DELETE FROM notifications WHERE user_id = ?",
      "DELETE FROM market_questions WHERE user_id = ?",
      "DELETE FROM password_resets WHERE user_id = ?",
      "DELETE FROM offers WHERE user_id = ?",
      "DELETE FROM devices WHERE user_id = ?",
      "DELETE FROM users WHERE id = ?",
    ].map((sql) => ({ sql, args: [user.id] })),
    "write"
  );
  await destroySession();
  redirect("/revendedores");
}

/* ---------- Inventario ---------- */

export async function addItems(
  _prev: ActionState,
  fd: FormData
): Promise<ActionState> {
  const user = await requireUser();
  const parsed = readItem(fd);
  if ("error" in parsed) return { error: parsed.error };
  const sizes = parseSizes(text(fd, "sizes", 300));
  if (sizes.length === 0) return { error: "Indica al menos una talla (ej: 9, 9.5, 10x2; o Única si no tiene)." };
  if (sizes.length > 60) return { error: "Máximo 60 unidades por registro." };

  // Un par usado es único y no sale en la web hasta que el dueño revise sus fotos: una unidad por registro, con la silueta elegida y fotos reales.
  if (parsed.data.condition === "usado" && !user.isAdmin) {
    if (sizes.length !== 1) return { error: "Cada par usado se sube por separado, con sus propias fotos (una talla, una unidad)." };
    if (parsed.data.kind === "tenis" && !parsed.data.catalogSlug) return { error: "Elige la silueta de la lista del catálogo: así el par queda en el modelo correcto." };
    const read = await readUsedPhotos(fd);
    if ("error" in read) return { error: read.error };
    const wear = text(fd, "wear", 2);
    const lead = usedNoteLead(wear, fd.get("box") === "1");
    const data = { ...parsed.data, notes: [lead, parsed.data.notes].filter(Boolean).join(" ").slice(0, 500) };
    await insertUsedItem(user.id, data, sizes[0], read.photos);
    refresh();
    return { ok: true, message: "Recibimos tu par usado. Revisamos las fotos y te avisamos si lo aprobamos o qué hay que corregir; hasta entonces no se publica." };
  }

  const n = await insertItems(user.id, parsed.data, sizes);
  await syncWeb(user.id);
  refresh();
  return { ok: true, message: n === 1 ? "Agregamos 1 artículo al inventario." : `Agregamos ${n} artículos al inventario.` };
}

export async function updateItem(
  _prev: ActionState,
  fd: FormData
): Promise<ActionState> {
  const user = await requireUser();
  const id = Number(fd.get("id"));
  if (!Number.isInteger(id)) return { error: "Par no encontrado." };
  const parsed = readItem(fd);
  if ("error" in parsed) return { error: parsed.error };
  const size = text(fd, "size", 12);
  if (!size) return { error: "Indica la talla." };
  const before = await itemPrice(user.id, id);
  const ok = await dbUpdateItem(user.id, id, { ...parsed.data, size });
  if (!ok) return { error: "Par no encontrado." };
  // Lo que ya estaba aprobado queda al día en la web (talla, estado) y, si cambió el precio, también el precio.
  await syncWeb(user.id);
  let note = "";
  if (before !== null && before !== parsed.data.expectedPrice) {
    try {
      const r = await syncSellerPrice(user.id, id, Date.now());
      if (r === "web") {
        revalidatePath("/", "layout");
        note = " El precio nuevo ya se ve en la página.";
      } else if (r === "varias-tallas") note = " Para que el precio cambie en la página, pon el mismo precio en todas las tallas que tienes de este par.";
      else if (r === "compartido") note = " Este par lo comparten varios vendedores: el precio de la página lo ajusta Pitsneakers.";
    } catch (e) {
      console.error("[catalogo] no se pudo pasar el precio nuevo a la web:", e);
    }
  }
  refresh();
  return { ok: true, message: `Cambios guardados.${note}` };
}

export async function sellItem(
  _prev: ActionState,
  fd: FormData
): Promise<ActionState> {
  const user = await requireUser();
  const id = Number(fd.get("id"));
  if (!Number.isInteger(id)) return { error: "Par no encontrado." };
  const soldPrice = money(fd, "soldPrice");
  if (soldPrice === null || soldPrice <= 0) return { error: "Indica el precio de venta." };
  const soldDate = text(fd, "soldDate", 10) || todayBogota();
  if (!isValidDate(soldDate)) return { error: "La fecha de venta no es válida." };
  const channelRaw = text(fd, "soldChannel", 30);
  const soldChannel = (SALE_CHANNELS as readonly string[]).includes(channelRaw) ? channelRaw : "Otro";
  const ok = await dbSellItem(user.id, id, {
    soldPrice,
    soldDate,
    soldChannel,
    saleFees: money(fd, "saleFees") ?? 0,
    buyer: text(fd, "buyer", 80),
  });
  if (!ok) return { error: "No pudimos registrar la venta (¿ya estaba vendido?)." };
  await syncWeb(user.id);
  refresh();
  return { ok: true, message: "Venta registrada." };
}

export async function setStatus(fd: FormData): Promise<void> {
  const user = await requireUser();
  const id = Number(fd.get("id"));
  const status = fd.get("status");
  if (!Number.isInteger(id) || (status !== "stock" && status !== "reservado")) return;
  if (await setItemStatus(user.id, id, status)) await syncWeb(user.id);
  refresh();
}

export async function deleteItem(fd: FormData): Promise<void> {
  const user = await requireUser();
  const id = Number(fd.get("id"));
  if (!Number.isInteger(id)) return;
  if (await dbDeleteItem(user.id, id)) await syncWeb(user.id);
  refresh();
}

export async function importCsv(
  _prev: ActionState,
  fd: FormData
): Promise<ActionState> {
  const user = await requireUser();
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Elige un archivo .csv." };
  if (file.size > 400_000) return { error: "El archivo es muy grande (máx. 400 KB)." };
  const { rows, errors } = parseInventoryCsv(await file.text(), todayBogota());
  if (rows.length === 0) return { error: errors[0] ?? "No encontramos pares para importar." };
  const n = await insertImported(user.id, rows);
  await syncWeb(user.id);
  refresh();
  const skipped = errors.length
    ? ` ${errors.length} fila(s) omitida(s): ${errors.slice(0, 3).join(" ")}`
    : "";
  return {
    ok: true,
    message: `Importamos ${n} par(es) (límite ${MAX_IMPORT_ROWS} por archivo).${skipped}`,
  };
}

/* ---------- Envolturas: si la base de datos falla, el formulario muestra un aviso claro en vez de la pantalla de error ---------- */

const DB_ERROR = "No pudimos conectar con el servidor en este momento. Intenta de nuevo en unos minutos.";

export async function register(prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    return await registerInner(prev, fd);
  } catch (e) {
    unstable_rethrow(e);
    console.error("[register] error:", e);
    return { error: DB_ERROR };
  }
}

export async function login(prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    return await loginInner(prev, fd);
  } catch (e) {
    unstable_rethrow(e);
    console.error("[login] error:", e);
    return { error: DB_ERROR };
  }
}
