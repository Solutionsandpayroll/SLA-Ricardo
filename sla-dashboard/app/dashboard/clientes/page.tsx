import { getServerSession } from "next-auth/next";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ClientesManager } from "./clientes-manager";

export const dynamic = "force-dynamic";

interface ClienteAgrupado {
  nombre: string;
  dominio: string;
  pais: string | null;
  solicitudes: number;
}

// Si viene un correo (usuario@dominio.com) se queda solo con el dominio.
function aDominio(valor?: string | null): string {
  const texto = (valor ?? "").trim().toLowerCase();
  if (!texto) return "";
  return texto.includes("@") ? (texto.split("@").pop() ?? "") : texto;
}

export default async function ClientesPage() {
  const session = await getServerSession(authOptions);

  const rol = (session?.user as { role?: string } | undefined)?.role;
  const esAdmin = rol === "ADMIN";

  // Clientes registrados (tabla Cliente) y solicitudes detectadas.
  const [clientesRegistrados, solicitudes] = await Promise.all([
    prisma.cliente.findMany({
      select: { nombre: true, dominio: true, pais: true },
      orderBy: { nombre: "asc" },
    }),
    prisma.solicitud.findMany({
      where: {
        nombreCliente: {
          not: "",
        },
      },
      select: {
        nombreCliente: true,
        correoCliente: true,
        paisCliente: true,
      },
      orderBy: {
        nombreCliente: "asc",
      },
    }),
  ]);

  const clientesAgrupados = new Map<string, ClienteAgrupado>();

  // 1) Primero los clientes registrados, para que aparezcan aunque
  //    todavía no tengan solicitudes.
  for (const cliente of clientesRegistrados) {
    const nombre = cliente.nombre?.trim();

    if (!nombre) continue;

    const clave = nombre.toLocaleLowerCase("es");

    if (clientesAgrupados.has(clave)) continue;

    clientesAgrupados.set(clave, {
      nombre,
      dominio: aDominio(cliente.dominio),
      pais: cliente.pais ?? null,
      solicitudes: 0,
    });
  }

  // 2) Luego se cuentan las solicitudes por cliente.
  for (const solicitud of solicitudes) {
    const nombre = solicitud.nombreCliente?.trim();

    if (!nombre) continue;

    const clave = nombre.toLocaleLowerCase("es");
    const clienteExistente = clientesAgrupados.get(clave);

    if (clienteExistente) {
      clienteExistente.solicitudes += 1;

      if (!clienteExistente.dominio && solicitud.correoCliente) {
        clienteExistente.dominio = aDominio(solicitud.correoCliente);
      }

      if (!clienteExistente.pais && solicitud.paisCliente) {
        clienteExistente.pais = solicitud.paisCliente;
      }

      continue;
    }

    clientesAgrupados.set(clave, {
      nombre,
      dominio: aDominio(solicitud.correoCliente),
      pais: solicitud.paisCliente ?? null,
      solicitudes: 1,
    });
  }

  const clientes = Array.from(clientesAgrupados.values())
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
    .map((cliente, index) => ({
      id: `cliente-${index + 1}`,
      ...cliente,
    }));

  return <ClientesManager clientes={clientes} esAdmin={esAdmin} />;
}