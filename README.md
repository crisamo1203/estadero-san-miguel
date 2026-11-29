# Estadero San Miguel

App web (PWA) para la caja de un estadero: punto de venta con tarjetas por marca, inventario en unidades y canastas, registro de compras a proveedores, cierre de caja diario y gestión de usuarios.

- **Caja** — tarjetas de productos por marca, carrito flotante y cobro en efectivo con cambio.
- **Inventario** — stock en unidades y canastas con aviso cuando queda poco.
- **Compras** — registro de compras a proveedores y actualización de stock.
- **Cierre** — totales del día por forma de pago y botellas por marca.
- **Usuarios** — solo un Dueño crea usuarios, cambia PIN o desactiva cuentas; cada persona tiene un único rol (Dueño o Empleado).

## Desarrollo

```sh
npm i
npm run dev
```

## Estructura de datos

Las tablas y funciones del backend (producto, ventas, compras, usuarios) están en `drizzle/migrations/`. Los datos reales de productos, ventas y usuarios se exportan por aparte desde el panel del respaldo, no viajan con el código.

Para una instalación vacía, `docs/sql/estadero-san-miguel.sql` reúne el esquema completo y los ajustes actuales en un único script. No ejecutarlo sobre una instalación existente. Las migraciones aplicadas son únicamente las registradas en `drizzle/migrations/meta/_journal.json`; no ejecutar todos los archivos con un comodín.

Los requisitos del ajuste están conservados en `docs/ajustes-solicitados.md`. El ingreso es únicamente por usuario y PIN de seis dígitos; no hay registro público ni creación inicial de un dueño desde la app. En una instalación nueva, el primer Dueño debe aprovisionarse de forma privada con el mismo mecanismo de derivación del PIN que usa el servidor.

Las claves privadas (`PIN_PEPPER` y las credenciales privilegiadas del servidor) no se guardan en GitHub. La configuración de autenticación del proveedor y los datos reales se migran por separado del esquema SQL.

## Pruebas

```sh
bunx vitest run --maxWorkers=2
```

Las pruebas de permisos y compras usan una base PostgreSQL aislada en memoria; no cambian productos, ventas ni usuarios reales.

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/c8298ea1-4f17-4a31-a328-e3f8f89c0356).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.
