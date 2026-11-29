-- 1. Limpiar rol 'staff' duplicado en usuarios que son 'admin' (Dueño)
DELETE FROM public.user_roles
WHERE role = 'staff'
  AND user_id IN (
    SELECT user_id FROM public.user_roles WHERE role = 'admin'
  );

-- 2. Helper para verificar si el usuario activo es Dueño (admin) o Empleado (staff)
CREATE OR REPLACE FUNCTION public.has_any_role(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles r
    JOIN public.profiles p ON p.id = r.user_id
    WHERE r.user_id = _user_id
      AND r.role IN ('admin', 'staff')
      AND p.activo
  )
$$;

-- 3. Actualizar políticas RLS para que Dueño (admin) y Empleado (staff) operen sin duplicar roles
DROP POLICY IF EXISTS "staff read productos" ON public.productos;
CREATE POLICY "staff or admin read productos" ON public.productos
  FOR SELECT TO authenticated USING (public.has_any_role(auth.uid()));

DROP POLICY IF EXISTS "staff read ventas" ON public.ventas;
CREATE POLICY "staff or admin read ventas" ON public.ventas
  FOR SELECT TO authenticated USING (public.has_any_role(auth.uid()));

DROP POLICY IF EXISTS "staff read vd" ON public.ventas_detalle;
CREATE POLICY "staff or admin read vd" ON public.ventas_detalle
  FOR SELECT TO authenticated USING (public.has_any_role(auth.uid()));

DROP POLICY IF EXISTS "staff read compras" ON public.compras;
CREATE POLICY "staff or admin read compras" ON public.compras
  FOR SELECT TO authenticated USING (public.has_any_role(auth.uid()));

DROP POLICY IF EXISTS "staff read cd" ON public.compras_detalle;
CREATE POLICY "staff or admin read cd" ON public.compras_detalle
  FOR SELECT TO authenticated USING (public.has_any_role(auth.uid()));

-- 4. Actualizar funciones RPC de ventas y compras para aceptar Dueño o Empleado
CREATE OR REPLACE FUNCTION public.registrar_venta(_items jsonb, _metodo text, _recibido numeric)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; it jsonb; p public.productos; u int; pr numeric; tot numeric := 0;
BEGIN
  IF NOT public.has_any_role(auth.uid()) THEN RAISE EXCEPTION 'Usuario no autorizado'; END IF;
  IF _metodo NOT IN ('efectivo','nequi','daviplata','tarjeta') THEN RAISE EXCEPTION 'Método inválido'; END IF;
  INSERT INTO ventas(metodo_pago, usuario_id) VALUES (_metodo, auth.uid()) RETURNING id INTO v_id;
  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    SELECT * INTO p FROM productos WHERE id = (it->>'producto_id')::uuid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Producto no existe'; END IF;
    IF (it->>'cantidad')::int <= 0 THEN RAISE EXCEPTION 'Cantidad inválida'; END IF;
    IF it->>'tipo' = 'canasta' THEN
      u := (it->>'cantidad')::int * p.unidades_por_canasta;
      pr := p.precio_canasta;
    ELSE
      u := (it->>'cantidad')::int;
      pr := p.precio_unidad;
    END IF;
    INSERT INTO ventas_detalle(venta_id, producto_id, tipo, cantidad, unidades_totales, precio, subtotal)
    VALUES (v_id, p.id, it->>'tipo', (it->>'cantidad')::int, u, pr, pr * (it->>'cantidad')::int);
    UPDATE productos SET stock_unidades = stock_unidades - u WHERE id = p.id;
    tot := tot + pr * (it->>'cantidad')::int;
  END LOOP;
  UPDATE ventas SET total = tot, recibido = _recibido,
    cambio = CASE WHEN _metodo = 'efectivo' AND _recibido IS NOT NULL THEN _recibido - tot END
  WHERE id = v_id;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.registrar_compra(_proveedor text, _items jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c_id uuid; it jsonb; p public.productos; u int; cst numeric; tot numeric := 0;
BEGIN
  IF NOT public.has_any_role(auth.uid()) THEN RAISE EXCEPTION 'Usuario no autorizado'; END IF;
  INSERT INTO compras(proveedor, usuario_id) VALUES (coalesce(nullif(trim(_proveedor),''),'Sin proveedor'), auth.uid()) RETURNING id INTO c_id;
  FOR it IN SELECT * FROM jsonb_array_elements(_items) LOOP
    SELECT * INTO p FROM productos WHERE id = (it->>'producto_id')::uuid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Producto no existe'; END IF;
    IF (it->>'cantidad')::int <= 0 THEN RAISE EXCEPTION 'Cantidad inválida'; END IF;
    u := CASE WHEN it->>'tipo' = 'canasta' THEN (it->>'cantidad')::int * p.unidades_por_canasta ELSE (it->>'cantidad')::int END;
    cst := coalesce((it->>'costo')::numeric, 0);
    INSERT INTO compras_detalle(compra_id, producto_id, tipo, cantidad, unidades_totales, costo, subtotal)
    VALUES (c_id, p.id, it->>'tipo', (it->>'cantidad')::int, u, cst, cst * (it->>'cantidad')::int);
    UPDATE productos SET
      stock_unidades = stock_unidades + u,
      costo_unidad = CASE
        WHEN cst > 0 AND it->>'tipo' = 'canasta' THEN round(cst / GREATEST(p.unidades_por_canasta, 1), 2)
        WHEN cst > 0 AND it->>'tipo' = 'unidad' THEN cst
        ELSE costo_unidad
      END
    WHERE id = p.id;
    tot := tot + cst * (it->>'cantidad')::int;
  END LOOP;
  UPDATE compras SET total = tot WHERE id = c_id;
  RETURN c_id;
END $$;
