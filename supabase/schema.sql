-- ============================================================================
-- MÁGICA · Base de Datos Normalizada hasta 3FN (Tercera Forma Normal)
-- Copia y pega este script completo en: Supabase > SQL Editor > New query > Run
--
-- Estructura en 3FN (sin categorías ni datos por defecto):
--   1. public.categories      -> Categorías creadas libremente por el vendedor
--   2. public.subcategories   -> Subcategorías opcionales por categoría
--   3. public.products        -> Productos con stock y referencia íntegra a cat/subcat
--   4. public.product_offers  -> Ofertas separadas (sin dependencias transitivas)
--   5. public.v_catalog_products -> Vista optimizada con precio efectivo y % descuento
-- ============================================================================

create extension if not exists pgcrypto;

-- Función genérica para mantener updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 1. TABLA: categories (1FN, 2FN, 3FN)
-- ============================================================================
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null unique,
  description text not null default '',
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_categories_updated_at on public.categories;
create trigger trg_categories_updated_at
  before update on public.categories
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- 2. TABLA: subcategories (1FN, 2FN, 3FN)
--    Opcional por categoría: una categoría puede tener 0, 1 o N subcategorías.
--    UNIQUE (id, category_id) permite llave foránea compuesta desde products
--    para impedir que un producto apunte a una subcategoría de otra categoría.
-- ============================================================================
create table if not exists public.subcategories (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete cascade,
  slug text not null,
  name text not null,
  description text not null default '',
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (category_id, slug),
  unique (category_id, name),
  unique (id, category_id)
);

create index if not exists idx_subcategories_category
  on public.subcategories (category_id, active, sort_order);

drop trigger if exists trg_subcategories_updated_at on public.subcategories;
create trigger trg_subcategories_updated_at
  before update on public.subcategories
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- 3. TABLA: products (1FN, 2FN, 3FN)
--    - category_id es obligatorio (todo producto pertenece a una categoría).
--    - subcategory_id es NULLABLE (solo se llena si el vendedor usa subcategorías).
--    - FK compuesta (subcategory_id, category_id) garantiza integridad 3FN.
--    - stock_quantity controla el inventario disponible (>= 0).
-- ============================================================================
create table if not exists public.products (
  id text primary key,
  category_id uuid not null references public.categories(id) on delete restrict,
  subcategory_id uuid null,
  title text not null,
  short_description text not null,
  full_description text not null default '',
  price numeric(10, 2) not null check (price >= 0),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  image text not null,
  badge text null,
  featured boolean not null default false,
  active boolean not null default true,
  whatsapp_catalog_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fk_products_subcategory_matches_category
    foreign key (subcategory_id, category_id)
    references public.subcategories (id, category_id)
    on update cascade
    on delete restrict
);

create index if not exists idx_products_catalog_filter
  on public.products (active, category_id, subcategory_id, featured desc, created_at desc);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row
  execute function public.set_updated_at();

-- Al eliminar una subcategoría, los productos pasan a quedar en su categoría padre (subcategory_id = NULL)
create or replace function public.detach_products_on_subcategory_delete()
returns trigger
language plpgsql
as $$
begin
  update public.products
  set subcategory_id = null
  where subcategory_id = old.id;
  return old;
end;
$$;

drop trigger if exists trg_subcategories_before_delete on public.subcategories;
create trigger trg_subcategories_before_delete
  before delete on public.subcategories
  for each row
  execute function public.detach_products_on_subcategory_delete();

-- ============================================================================
-- 4. TABLA: product_offers (1FN, 2FN, 3FN)
--    Separada de products para evitar atributos nulos y dependencias transitivas.
--    El % de descuento es un atributo derivado y se calcula en la vista.
-- ============================================================================
create table if not exists public.product_offers (
  id uuid primary key default gen_random_uuid(),
  product_id text not null unique references public.products(id) on delete cascade,
  offer_price numeric(10, 2) not null check (offer_price >= 0),
  label text not null default 'Oferta',
  starts_at timestamptz null,
  ends_at timestamptz null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_offer_dates check (
    ends_at is null or starts_at is null or ends_at > starts_at
  )
);

create index if not exists idx_product_offers_active
  on public.product_offers (active, product_id);

drop trigger if exists trg_product_offers_updated_at on public.product_offers;
create trigger trg_product_offers_updated_at
  before update on public.product_offers
  for each row
  execute function public.set_updated_at();

-- Validación de integridad: el precio de oferta debe ser menor al precio regular del producto
create or replace function public.validate_offer_price()
returns trigger
language plpgsql
as $$
declare
  base_price numeric(10, 2);
begin
  select price into base_price
  from public.products
  where id = new.product_id;

  if base_price is not null and new.offer_price >= base_price then
    raise exception 'El precio de oferta (%) debe ser menor al precio regular (%)', new.offer_price, base_price;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_offer_price on public.product_offers;
create trigger trg_validate_offer_price
  before insert or update on public.product_offers
  for each row
  execute function public.validate_offer_price();

-- ============================================================================
-- 4B. TABLA: product_images (1FN, 2FN, 3FN)
--     Almacena hasta múltiples imágenes ordenadas por producto (0 = portada, 1, 2...).
-- ============================================================================
create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on delete cascade,
  image_url text not null,
  position smallint not null default 0 check (position >= 0 and position < 10),
  created_at timestamptz not null default now(),
  unique (product_id, position)
);

create index if not exists idx_product_images_product
  on public.product_images (product_id, position asc);

-- ============================================================================
-- 4C. TABLA: product_variants (1FN, 2FN, 3FN)
--     Variantes opcionales de color con foto y stock independiente por producto.
--     Todos los colores comparten el precio/oferta del producto padre.
-- ============================================================================
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on delete cascade,
  color_name text not null,
  color_slug text not null,
  color_hex text not null default '#542883',
  image_url text not null,
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  position smallint not null default 0 check (position >= 0 and position < 50),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, color_slug)
);

create index if not exists idx_product_variants_product
  on public.product_variants (product_id, position asc);

drop trigger if exists trg_product_variants_updated_at on public.product_variants;
create trigger trg_product_variants_updated_at
  before update on public.product_variants
  for each row
  execute function public.set_updated_at();

-- ============================================================================
-- 5. VISTA DE LECTURA OPTIMIZADA (respeta RLS mediante security_invoker = true)
-- ============================================================================
drop view if exists public.v_catalog_products;
create or replace view public.v_catalog_products
with (security_invoker = true)
as
select
  p.id,
  p.category_id,
  c.slug as category_slug,
  c.name as category_name,
  p.subcategory_id,
  s.slug as subcategory_slug,
  s.name as subcategory_name,
  p.title,
  p.short_description,
  p.full_description,
  p.price,
  coalesce(
    (
      select sum(pv.stock_quantity)::integer
      from public.product_variants pv
      where pv.product_id = p.id and pv.active = true
    ),
    p.stock_quantity
  ) as stock_quantity,
  p.image,
  coalesce(
    (
      select array_agg(pi.image_url order by pi.position asc)
      from public.product_images pi
      where pi.product_id = p.id
    ),
    array[p.image]
  ) as images,
  coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', pv.id,
          'color_name', pv.color_name,
          'color_slug', pv.color_slug,
          'color_hex', pv.color_hex,
          'image_url', pv.image_url,
          'stock_quantity', pv.stock_quantity,
          'position', pv.position
        )
        order by pv.position asc, pv.created_at asc
      )
      from public.product_variants pv
      where pv.product_id = p.id and pv.active = true
    ),
    '[]'::jsonb
  ) as variants,
  p.badge,
  p.featured,
  p.active,
  p.whatsapp_catalog_url,
  p.created_at,
  p.updated_at,
  o.id as offer_id,
  (
    o.id is not null
    and o.active = true
    and o.offer_price < p.price
    and (o.starts_at is null or o.starts_at <= now())
    and (o.ends_at is null or o.ends_at >= now())
  ) as is_on_sale,
  case
    when (
      o.id is not null
      and o.active = true
      and o.offer_price < p.price
      and (o.starts_at is null or o.starts_at <= now())
      and (o.ends_at is null or o.ends_at >= now())
    ) then o.offer_price
    else null
  end as offer_price,
  case
    when (
      o.id is not null
      and o.active = true
      and o.offer_price < p.price
      and (o.starts_at is null or o.starts_at <= now())
      and (o.ends_at is null or o.ends_at >= now())
    ) then o.label
    else null
  end as offer_label,
  case
    when (
      o.id is not null
      and o.active = true
      and o.offer_price < p.price
      and p.price > 0
      and (o.starts_at is null or o.starts_at <= now())
      and (o.ends_at is null or o.ends_at >= now())
    ) then round(((p.price - o.offer_price) / p.price) * 100)::integer
    else null
  end as discount_percent,
  case
    when (
      o.id is not null
      and o.active = true
      and o.offer_price < p.price
      and (o.starts_at is null or o.starts_at <= now())
      and (o.ends_at is null or o.ends_at >= now())
    ) then o.offer_price
    else p.price
  end as effective_price
from public.products p
inner join public.categories c on c.id = p.category_id
left join public.subcategories s on s.id = p.subcategory_id
left join public.product_offers o on o.product_id = p.id;

-- ============================================================================
-- 6. PERMISOS DE ROLES (GRANT) + SEGURIDAD Row Level Security (RLS)
-- ============================================================================
grant usage on schema public to anon, authenticated;

grant select on
  public.categories,
  public.subcategories,
  public.products,
  public.product_offers,
  public.product_images,
  public.product_variants,
  public.v_catalog_products
to anon, authenticated;

grant insert, update, delete on
  public.categories,
  public.subcategories,
  public.products,
  public.product_offers,
  public.product_images,
  public.product_variants
to authenticated;

alter table public.categories enable row level security;
alter table public.subcategories enable row level security;
alter table public.products enable row level security;
alter table public.product_offers enable row level security;
alter table public.product_images enable row level security;
alter table public.product_variants enable row level security;

-- categories
drop policy if exists "Public read active categories" on public.categories;
create policy "Public read active categories"
  on public.categories for select to anon, authenticated
  using (active = true);

drop policy if exists "Authenticated manage categories" on public.categories;
create policy "Authenticated manage categories"
  on public.categories for all to authenticated
  using (true) with check (true);

-- subcategories
drop policy if exists "Public read active subcategories" on public.subcategories;
create policy "Public read active subcategories"
  on public.subcategories for select to anon, authenticated
  using (active = true);

drop policy if exists "Authenticated manage subcategories" on public.subcategories;
create policy "Authenticated manage subcategories"
  on public.subcategories for all to authenticated
  using (true) with check (true);

-- products
drop policy if exists "Public read active products" on public.products;
create policy "Public read active products"
  on public.products for select to anon, authenticated
  using (active = true);

drop policy if exists "Authenticated manage products" on public.products;
create policy "Authenticated manage products"
  on public.products for all to authenticated
  using (true) with check (true);

-- product_offers
drop policy if exists "Public read active offers" on public.product_offers;
create policy "Public read active offers"
  on public.product_offers for select to anon, authenticated
  using (active = true);

drop policy if exists "Authenticated manage offers" on public.product_offers;
create policy "Authenticated manage offers"
  on public.product_offers for all to authenticated
  using (true) with check (true);

-- product_images
drop policy if exists "Public read product images" on public.product_images;
create policy "Public read product images"
  on public.product_images for select to anon, authenticated
  using (true);

drop policy if exists "Authenticated manage product images" on public.product_images;
create policy "Authenticated manage product images"
  on public.product_images for all to authenticated
  using (true) with check (true);

-- product_variants
drop policy if exists "Public read product variants" on public.product_variants;
create policy "Public read product variants"
  on public.product_variants for select to anon, authenticated
  using (active = true);

drop policy if exists "Authenticated manage product variants" on public.product_variants;
create policy "Authenticated manage product variants"
  on public.product_variants for all to authenticated
  using (true) with check (true);

-- ============================================================================
-- 7. STORAGE: Bucket público para fotos de productos
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view product images" on storage.objects;
create policy "Public can view product images"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'product-images');

drop policy if exists "Authenticated can upload product images" on storage.objects;
create policy "Authenticated can upload product images"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images');

drop policy if exists "Authenticated can update product images" on storage.objects;
create policy "Authenticated can update product images"
  on storage.objects for update to authenticated
  using (bucket_id = 'product-images');

drop policy if exists "Authenticated can delete product images" on storage.objects;
create policy "Authenticated can delete product images"
  on storage.objects for delete to authenticated
  using (bucket_id = 'product-images');
