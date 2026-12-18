-- Startdata: de behandelingen en prijzen zoals ze op 18-12-2026 op liensbrows.nl staan.
-- Duur alleen ingevuld waar de website die exact vermeldt; de rest vult de eigenaar
-- in via Beheer → Instellingen. Online boeken staat overal UIT tot de eigenaar het aanzet.
-- Herhaald uitvoeren is veilig (on conflict do nothing).
insert into public.treatments (slug, name, category, price_cents, duration_minutes, page_url, sort_order) values
  ('powder-brows',                    'Powder Brows',                                        'PMU',             34900, null, '/ombre-powderbrows-den-haag/', 10),
  ('ombre-powder-brows',              'Ombré Powder Brows',                                  'PMU',             34900, null, '/ombre-powderbrows-den-haag/', 20),
  ('microblading',                    'Microblading',                                        'PMU',             34900, null, '/microblading-den-haag/',      30),
  ('nano-brows',                      'Nano Brows',                                          'PMU',             39900, null, '/nano-brows-den-haag/',        40),
  ('brow-lamination',                 'Brow Lamination',                                     'Lamination',       4500, null, '/brow-lamination-den-haag/',   50),
  ('brow-lamination-shape',           'Brow Lamination + Shape',                             'Lamination',       5000, null, '/brow-lamination-den-haag/',   60),
  ('brow-lamination-shape-tint',      'Brow Lamination + Shape + Tint',                      'Lamination',       5500, null, '/brow-lamination-den-haag/',   70),
  ('brow-shape',                      'Brow Shape',                                          'Shape',            2500, null, '/brow-shape-den-haag/',        80),
  ('shape-tint',                      'Shape + Tint',                                        'Shape',            3900, null, '/shape-tint-den-haag/',        90),
  ('halal-lamination-blonderen',      'Brow Lamination + Blonderen (Halal)',                 'Halal Brows',      5500, null, '/halal-brows-den-haag/',      100),
  ('halal-hybrid-tint-blonderen',     'Hybrid Tint + Blonderen (Halal)',                     'Halal Brows',      4500, null, '/halal-brows-den-haag/',      110),
  ('halal-lamination-tint-blonderen', 'Brow Lamination incl. Hybrid Tint + Blonderen (Halal)','Halal Brows',     7000,   90, '/halal-brows-den-haag/',      120),
  ('spray-tan',                       'Spray Tan',                                           'Spray Tan',        6500, null, '/airbrush-spray-tan-den-haag/',130)
on conflict (slug) do nothing;
