-- herstel tekens die bij het plakken verkeerd zijn overgekomen
alter table public.loyalty_settings alter column terms set default E'Eenmalig te gebruiken op één in aanmerking komende behandeling. Niet inwisselbaar voor geld en niet te combineren met andere acties.';
update public.loyalty_settings set terms = E'Eenmalig te gebruiken op één in aanmerking komende behandeling. Niet inwisselbaar voor geld en niet te combineren met andere acties.' where id = 1;
update public.treatments set name = E'Ombré Powder Brows' where slug = 'ombre-powder-brows';
select (select terms from public.loyalty_settings) t, (select name from public.treatments where slug='ombre-powder-brows') n;
