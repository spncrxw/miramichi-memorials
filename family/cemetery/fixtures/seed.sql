-- Fictional notices for the cemetery pages in local development (local D1
-- only; every name and date is invented). Loaded by load.sh after the
-- family-tree fixture (family/fixtures/load.sh), whose four obituaries
-- (fixture-donald, -ruth, -helen, -james) also get resting places.

DELETE FROM obituaries WHERE id LIKE 'fixture-cem-%';

INSERT INTO obituaries (id, source, source_id, name, funeral_home, birth_date, passing_date, source_created_at, first_seen_at, last_synced_at) VALUES
('fixture-cem-1', 'fixture', 'cem-1', 'Bernadette (Arsenault) McLean', 'Riverbend Funeral Home (fixture)', '1931-04-02', '2011-11-19', '2011-11-20T12:00:00Z', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z'),
('fixture-cem-2', 'fixture', 'cem-2', 'Joseph "Joe" Allain Jr.', 'Riverbend Funeral Home (fixture)', '1948-08-30', '2016-02-07', '2016-02-08T12:00:00Z', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z'),
('fixture-cem-3', 'fixture', 'cem-3', 'Marguerite Élise Doucet', 'Riverbend Funeral Home (fixture)', NULL, '2019-06-21', '2019-06-22T12:00:00Z', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z'),
('fixture-cem-4', 'fixture', 'cem-4', 'Lucien A. St. Onge', 'Riverbend Funeral Home (fixture)', '1940-01-15', '2021-03-02', '2021-03-03T12:00:00Z', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z'),
('fixture-cem-5', 'fixture', 'cem-5', 'Wallace Hierlihy', 'Riverbend Funeral Home (fixture)', '1929-12-01', '2009-09-09', '2009-09-10T12:00:00Z', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z'),
('fixture-cem-6', 'fixture', 'cem-6', 'Ada Ross', 'Riverbend Funeral Home (fixture)', NULL, '2014-05-05', '2014-05-06T12:00:00Z', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z');
