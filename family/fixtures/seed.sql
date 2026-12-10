-- Fictional family-tree fixture for local development. Every name, date and
-- notice here is invented. Load with family/fixtures/load.sh (local D1 only).
--
-- Four generations of the MacTavish and Savoie families (31 people):
--   Angus + Flora MacTavish  ->  Donald "Donnie", Ruth; Thomas is only a
--                                *possible* brother of Donald
--   Rémi + Yvonne Savoie     ->  Marie; Alcide is only a *possible* son
--   Donald m. 1) Marie Savoie (d. 1975): John, Mary-Ellen, James, Anne,
--                                        Robert, Catherine
--             2) Helen Gallant: Michael (half-brother to the six)
--   Helen's son Kevin Hachey (father Gerald, her *former* husband) is
--   Donald's stepson. Anne has a *partner*, Dale.
--   Grandchildren via John, Mary-Ellen and James; James has a former wife
--   (Denise, mother of Liam), a wife (Carol, mother of Emma) and a stepson.
-- Covers: step, half (inferred and stated), former, partner, 'possible' links,
-- unknown is_deceased, maiden names, nicknames, and a person with many children.
-- Then proof levels and evidence rows (all five levels; see the end).

DELETE FROM relationship_evidence WHERE rel_id IN (
  SELECT rel_id FROM relationships WHERE person_a LIKE 'p_fx_%' OR person_b LIKE 'p_fx_%'
) OR obituary_id LIKE 'fixture-%';
DELETE FROM relationships WHERE person_a LIKE 'p_fx_%' OR person_b LIKE 'p_fx_%';
DELETE FROM person_obituaries WHERE person_id LIKE 'p_fx_%';
DELETE FROM people WHERE id LIKE 'p_fx_%';
DELETE FROM obituaries WHERE id LIKE 'fixture-%';

-- ---------------------------------------------------------------------------
-- obituaries

INSERT INTO obituaries (id, source, source_id, name, funeral_home, body_html, body_text, birth_date, passing_date, funeral_date, source_created_at, first_seen_at, last_synced_at) VALUES
('fixture-donald', 'fixture', 'donald', 'Donald "Donnie" MacTavish', 'Riverbend Funeral Home (fixture)',
 '<p>The death of Donald "Donnie" MacTavish of Chatham occurred on March 3, 2008. Born in Chatham in 1925, he was the son of the late Angus and Flora (Doucet) MacTavish.</p><p>He is survived by his wife Helen (Gallant); his children John (Linda) of Moncton, Mary-Ellen Lynch (Peter) of Newcastle, James (Carol) of Chatham, Anne (Dale Kingston) of Halifax, Robert of Loggieville, Catherine Daley of Nelson and Michael of Miramichi; his stepson Kevin Hachey; and his sister Ruth Ward. He was predeceased by his first wife Marie (Savoie) MacTavish.</p>',
 'The death of Donald "Donnie" MacTavish of Chatham occurred on March 3, 2008. Born in Chatham in 1925, he was the son of the late Angus and Flora (Doucet) MacTavish. He is survived by his wife Helen (Gallant); his children John (Linda) of Moncton, Mary-Ellen Lynch (Peter) of Newcastle, James (Carol) of Chatham, Anne (Dale Kingston) of Halifax, Robert of Loggieville, Catherine Daley of Nelson and Michael of Miramichi; his stepson Kevin Hachey; and his sister Ruth Ward. He was predeceased by his first wife Marie (Savoie) MacTavish.',
 '1925-06-14', '2008-03-03', '2008-03-07', '2008-03-04T12:00:00Z', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z'),
('fixture-ruth', 'fixture', 'ruth', 'Ruth Ward', 'Riverbend Funeral Home (fixture)',
 '<p>Ruth (MacTavish) Ward of Newcastle passed away on October 9, 2015, at the age of 87. She was the daughter of the late Angus and Flora MacTavish. She leaves her brother Thomas MacTavish of Bathurst and many nieces and nephews. She was predeceased by her brother Donald.</p>',
 'Ruth (MacTavish) Ward of Newcastle passed away on October 9, 2015, at the age of 87. She was the daughter of the late Angus and Flora MacTavish. She leaves her brother Thomas MacTavish of Bathurst and many nieces and nephews. She was predeceased by her brother Donald.',
 '1928-01-22', '2015-10-09', NULL, '2015-10-10T12:00:00Z', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z'),
('fixture-helen', 'fixture', 'helen', 'Helen MacTavish', 'Riverbend Funeral Home (fixture)',
 '<p>Helen (Gallant) MacTavish, 84, of Chatham, passed away on May 21, 2019. She was predeceased by her husband Donald MacTavish. She is survived by her sons Kevin Hachey of Moncton and Michael MacTavish of Miramichi, her stepchildren, and the father of her eldest son, Gerald Hachey.</p>',
 'Helen (Gallant) MacTavish, 84, of Chatham, passed away on May 21, 2019. She was predeceased by her husband Donald MacTavish. She is survived by her sons Kevin Hachey of Moncton and Michael MacTavish of Miramichi, her stepchildren, and the father of her eldest son, Gerald Hachey.',
 '1935-02-11', '2019-05-21', '2019-05-25', '2019-05-22T12:00:00Z', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z'),
('fixture-james', 'fixture', 'james', 'James "Jim" MacTavish', 'Riverbend Funeral Home (fixture)',
 '<p>James "Jim" MacTavish of Chatham passed away suddenly on August 30, 2020. He is survived by his wife Carol; his children Liam (mother Denise Arsenault) and Emma; his stepson Tyler Bowes; and his siblings John, Mary-Ellen, Anne, Robert, Catherine and Michael. He was predeceased by his parents Donald and Marie MacTavish.</p>',
 'James "Jim" MacTavish of Chatham passed away suddenly on August 30, 2020. He is survived by his wife Carol; his children Liam (mother Denise Arsenault) and Emma; his stepson Tyler Bowes; and his siblings John, Mary-Ellen, Anne, Robert, Catherine and Michael. He was predeceased by his parents Donald and Marie MacTavish.',
 '1954-09-02', '2020-08-30', '2020-09-04', '2020-08-31T12:00:00Z', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z');

-- ---------------------------------------------------------------------------
-- people (31)

INSERT INTO people (id, display_name, given_names, surname, maiden_name, nicknames, sex, birth_date, birth_place, death_date, death_place, residence, is_deceased, obituary_id, updated_at) VALUES
-- generation 1
('p_fx_angus',   'Angus MacTavish',                'Angus',          'MacTavish', NULL,        NULL, 'M', '1898',       'Chatham',   '1971',       NULL,       'Chatham',     1, NULL, '2026-12-01T00:00:00Z'),
('p_fx_flora',   'Flora (Doucet) MacTavish',       'Flora',          'MacTavish', 'Doucet',    NULL, 'F', NULL,         NULL,        NULL,         NULL,       'Chatham',     1, NULL, '2026-12-01T00:00:00Z'),
('p_fx_remi',    'Rémi Savoie',                    'Rémi',           'Savoie',    NULL,        NULL, 'M', '1900',       NULL,        '1960',       NULL,       'Neguac',      1, NULL, '2026-12-01T00:00:00Z'),
('p_fx_yvonne',  'Yvonne (Robichaud) Savoie',      'Yvonne',         'Savoie',    'Robichaud', NULL, 'F', '1905',       NULL,        '1999',       NULL,       'Neguac',      1, NULL, '2026-12-01T00:00:00Z'),
-- generation 2
('p_fx_donald',  'Donald "Donnie" MacTavish',      'Donald',         'MacTavish', NULL,        '["Donnie"]', 'M', '1925-06-14', 'Chatham', '2008-03-03', 'Miramichi', 'Chatham', 1, 'fixture-donald', '2026-12-01T00:00:00Z'),
('p_fx_ruth',    'Ruth (MacTavish) Ward',          'Ruth',           'Ward',      'MacTavish', NULL, 'F', '1928-01-22', NULL,        '2015-10-09', NULL,       'Newcastle',   1, 'fixture-ruth', '2026-12-01T00:00:00Z'),
('p_fx_thomas',  'Thomas MacTavish',               'Thomas',         'MacTavish', NULL,        NULL, 'M', NULL,         NULL,        NULL,         NULL,       'Bathurst',    NULL, NULL, '2026-12-01T00:00:00Z'),
('p_fx_marie',   'Marie (Savoie) MacTavish',       'Marie',          'MacTavish', 'Savoie',    NULL, 'F', '1928',       'Neguac',    '1975',       NULL,       'Chatham',     1, NULL, '2026-12-01T00:00:00Z'),
('p_fx_alcide',  'Alcide Savoie',                  'Alcide',         'Savoie',    NULL,        NULL, 'M', NULL,         NULL,        NULL,         NULL,       NULL,          NULL, NULL, '2026-12-01T00:00:00Z'),
('p_fx_helen',   'Helen (Gallant) MacTavish',      'Helen',          'MacTavish', 'Gallant',   NULL, 'F', '1935-02-11', NULL,        '2019-05-21', 'Chatham',  'Chatham',     1, 'fixture-helen', '2026-12-01T00:00:00Z'),
('p_fx_gerald',  'Gerald Hachey',                  'Gerald',         'Hachey',    NULL,        NULL, 'M', NULL,         NULL,        NULL,         NULL,       NULL,          0, NULL, '2026-12-01T00:00:00Z'),
-- generation 3
('p_fx_john',    'John MacTavish',                 'John',           'MacTavish', NULL,        NULL, 'M', '1950',       NULL,        NULL,         NULL,       'Moncton',     0, NULL, '2026-12-01T00:00:00Z'),
('p_fx_linda',   'Linda MacTavish',                'Linda',          'MacTavish', NULL,        NULL, 'F', NULL,         NULL,        NULL,         NULL,       'Moncton',     0, NULL, '2026-12-01T00:00:00Z'),
('p_fx_maryellen','Mary-Ellen (MacTavish) Lynch',  'Mary-Ellen',     'Lynch',     'MacTavish', NULL, 'F', '1952',       NULL,        NULL,         NULL,       'Newcastle',   0, NULL, '2026-12-01T00:00:00Z'),
('p_fx_peter',   'Peter Lynch',                    'Peter',          'Lynch',     NULL,        NULL, 'M', NULL,         NULL,        NULL,         NULL,       'Newcastle',   0, NULL, '2026-12-01T00:00:00Z'),
('p_fx_james',   'James "Jim" MacTavish',          'James',          'MacTavish', NULL,        '["Jim","Jimmy"]', 'M', '1954-09-02', 'Chatham', '2020-08-30', 'Chatham', 'Chatham', 1, 'fixture-james', '2026-12-01T00:00:00Z'),
('p_fx_carol',   'Carol MacTavish',                'Carol',          'MacTavish', NULL,        NULL, 'F', NULL,         NULL,        NULL,         NULL,       'Chatham',     0, NULL, '2026-12-01T00:00:00Z'),
('p_fx_denise',  'Denise Arsenault',               'Denise',         'Arsenault', NULL,        NULL, 'F', NULL,         NULL,        NULL,         NULL,       NULL,          NULL, NULL, '2026-12-01T00:00:00Z'),
('p_fx_anne',    'Anne MacTavish',                 'Anne',           'MacTavish', NULL,        NULL, 'F', '1957',       NULL,        NULL,         NULL,       'Halifax',     NULL, NULL, '2026-12-01T00:00:00Z'),
('p_fx_dale',    'Dale Kingston',                  'Dale',           'Kingston',  NULL,        NULL, NULL, NULL,       NULL,        NULL,         NULL,       'Halifax',     NULL, NULL, '2026-12-01T00:00:00Z'),
('p_fx_robert',  'Robert MacTavish',               'Robert',         'MacTavish', NULL,        NULL, 'M', '1960',       NULL,        NULL,         NULL,       'Loggieville', 0, NULL, '2026-12-01T00:00:00Z'),
('p_fx_catherine','Catherine (MacTavish) Daley',   'Catherine',      'Daley',     'MacTavish', '["Kay"]', 'F', '1963', NULL,        NULL,         NULL,       'Nelson',      0, NULL, '2026-12-01T00:00:00Z'),
('p_fx_michael', 'Michael MacTavish',              'Michael',        'MacTavish', NULL,        NULL, 'M', '1971',       NULL,        NULL,         NULL,       'Miramichi',   0, NULL, '2026-12-01T00:00:00Z'),
('p_fx_kevin',   'Kevin Hachey',                   'Kevin',          'Hachey',    NULL,        NULL, 'M', '1958',       NULL,        NULL,         NULL,       'Moncton',     0, NULL, '2026-12-01T00:00:00Z'),
-- generation 4
('p_fx_sarah',   'Sarah MacTavish',                'Sarah',          'MacTavish', NULL,        NULL, 'F', '1978',       NULL,        NULL,         NULL,       NULL,          NULL, NULL, '2026-12-01T00:00:00Z'),
('p_fx_ian',     'Ian MacTavish',                  'Ian',            'MacTavish', NULL,        NULL, 'M', '1981',       NULL,        NULL,         NULL,       NULL,          NULL, NULL, '2026-12-01T00:00:00Z'),
('p_fx_owen',    'Owen Lynch',                     'Owen',           'Lynch',     NULL,        NULL, 'M', NULL,         NULL,        NULL,         NULL,       NULL,          NULL, NULL, '2026-12-01T00:00:00Z'),
('p_fx_kate',    'Kate (Lynch) Murray',            'Kate',           'Murray',    'Lynch',     NULL, 'F', NULL,         NULL,        NULL,         NULL,       NULL,          NULL, NULL, '2026-12-01T00:00:00Z'),
('p_fx_liam',    'Liam MacTavish',                 'Liam',           'MacTavish', NULL,        NULL, 'M', NULL,         NULL,        NULL,         NULL,       NULL,          0, NULL, '2026-12-01T00:00:00Z'),
('p_fx_emma',    'Emma MacTavish',                 'Emma',           'MacTavish', NULL,        NULL, 'F', NULL,         NULL,        NULL,         NULL,       NULL,          0, NULL, '2026-12-01T00:00:00Z'),
('p_fx_tyler',   'Tyler Bowes',                    'Tyler',          'Bowes',     NULL,        NULL, 'M', NULL,         NULL,        NULL,         NULL,       NULL,          0, NULL, '2026-12-01T00:00:00Z');

-- ---------------------------------------------------------------------------
-- person_obituaries

INSERT INTO person_obituaries (person_id, obituary_id, role, relation) VALUES
('p_fx_donald', 'fixture-donald', 'subject', NULL),
('p_fx_angus', 'fixture-donald', 'mentioned', 'father'),
('p_fx_flora', 'fixture-donald', 'mentioned', 'mother'),
('p_fx_helen', 'fixture-donald', 'mentioned', 'wife'),
('p_fx_marie', 'fixture-donald', 'mentioned', 'first wife'),
('p_fx_john', 'fixture-donald', 'mentioned', 'son'),
('p_fx_linda', 'fixture-donald', 'mentioned', 'daughter-in-law'),
('p_fx_maryellen', 'fixture-donald', 'mentioned', 'daughter'),
('p_fx_peter', 'fixture-donald', 'mentioned', 'son-in-law'),
('p_fx_james', 'fixture-donald', 'mentioned', 'son'),
('p_fx_carol', 'fixture-donald', 'mentioned', 'daughter-in-law'),
('p_fx_anne', 'fixture-donald', 'mentioned', 'daughter'),
('p_fx_robert', 'fixture-donald', 'mentioned', 'son'),
('p_fx_catherine', 'fixture-donald', 'mentioned', 'daughter'),
('p_fx_dale', 'fixture-donald', 'mentioned', 'partner of his daughter Anne'),
('p_fx_michael', 'fixture-donald', 'mentioned', 'son'),
('p_fx_kevin', 'fixture-donald', 'mentioned', 'stepson'),
('p_fx_ruth', 'fixture-donald', 'mentioned', 'sister'),
('p_fx_ruth', 'fixture-ruth', 'subject', NULL),
('p_fx_angus', 'fixture-ruth', 'mentioned', 'father'),
('p_fx_flora', 'fixture-ruth', 'mentioned', 'mother'),
('p_fx_thomas', 'fixture-ruth', 'mentioned', 'brother'),
('p_fx_donald', 'fixture-ruth', 'mentioned', 'brother'),
('p_fx_helen', 'fixture-helen', 'subject', NULL),
('p_fx_donald', 'fixture-helen', 'mentioned', 'husband'),
('p_fx_kevin', 'fixture-helen', 'mentioned', 'son'),
('p_fx_michael', 'fixture-helen', 'mentioned', 'son'),
('p_fx_gerald', 'fixture-helen', 'mentioned', 'father of her eldest son'),
('p_fx_james', 'fixture-james', 'subject', NULL),
('p_fx_carol', 'fixture-james', 'mentioned', 'wife'),
('p_fx_liam', 'fixture-james', 'mentioned', 'son'),
('p_fx_emma', 'fixture-james', 'mentioned', 'daughter'),
('p_fx_denise', 'fixture-james', 'mentioned', 'mother of his son'),
('p_fx_tyler', 'fixture-james', 'mentioned', 'stepson'),
('p_fx_john', 'fixture-james', 'mentioned', 'brother'),
('p_fx_maryellen', 'fixture-james', 'mentioned', 'sister'),
('p_fx_anne', 'fixture-james', 'mentioned', 'sister'),
('p_fx_robert', 'fixture-james', 'mentioned', 'brother'),
('p_fx_catherine', 'fixture-james', 'mentioned', 'sister'),
('p_fx_michael', 'fixture-james', 'mentioned', 'brother'),
('p_fx_donald', 'fixture-james', 'mentioned', 'father'),
('p_fx_marie', 'fixture-james', 'mentioned', 'mother');

-- ---------------------------------------------------------------------------
-- relationships. 'parent': person_a is a parent of person_b. Symmetric types
-- are stored once with person_a < person_b (min/max below).

INSERT INTO relationships (person_a, person_b, type, qualifier, confidence, status, evidence) VALUES
-- generation 1 -> 2
('p_fx_angus', 'p_fx_donald', 'parent', NULL, 0.97, 'confirmed', '["fixture-donald"]'),
('p_fx_flora', 'p_fx_donald', 'parent', NULL, 0.97, 'confirmed', '["fixture-donald"]'),
('p_fx_angus', 'p_fx_ruth', 'parent', NULL, 0.95, 'confirmed', '["fixture-ruth"]'),
('p_fx_flora', 'p_fx_ruth', 'parent', NULL, 0.95, 'confirmed', '["fixture-ruth"]'),
('p_fx_remi', 'p_fx_marie', 'parent', NULL, 0.9, 'confirmed', '["fixture-james"]'),
('p_fx_yvonne', 'p_fx_marie', 'parent', NULL, 0.9, 'confirmed', '["fixture-james"]'),
('p_fx_remi', 'p_fx_alcide', 'parent', NULL, 0.5, 'possible', '["fixture-james"]'),
-- generation 2 -> 3: Donald's seven children (six with Marie, Michael with Helen)
('p_fx_donald', 'p_fx_john', 'parent', NULL, 0.98, 'confirmed', '["fixture-donald","fixture-james"]'),
('p_fx_donald', 'p_fx_maryellen', 'parent', NULL, 0.98, 'confirmed', '["fixture-donald","fixture-james"]'),
('p_fx_donald', 'p_fx_james', 'parent', NULL, 0.98, 'confirmed', '["fixture-donald","fixture-james"]'),
('p_fx_donald', 'p_fx_anne', 'parent', NULL, 0.98, 'confirmed', '["fixture-donald","fixture-james"]'),
('p_fx_donald', 'p_fx_robert', 'parent', NULL, 0.98, 'confirmed', '["fixture-donald","fixture-james"]'),
('p_fx_donald', 'p_fx_catherine', 'parent', NULL, 0.98, 'confirmed', '["fixture-donald","fixture-james"]'),
('p_fx_donald', 'p_fx_michael', 'parent', NULL, 0.98, 'confirmed', '["fixture-donald","fixture-helen"]'),
('p_fx_donald', 'p_fx_kevin', 'parent', 'step', 0.95, 'confirmed', '["fixture-donald"]'),
('p_fx_marie', 'p_fx_john', 'parent', NULL, 0.9, 'confirmed', '["fixture-james"]'),
('p_fx_marie', 'p_fx_maryellen', 'parent', NULL, 0.9, 'confirmed', '["fixture-james"]'),
('p_fx_marie', 'p_fx_james', 'parent', NULL, 0.95, 'confirmed', '["fixture-james"]'),
('p_fx_marie', 'p_fx_anne', 'parent', NULL, 0.9, 'confirmed', '["fixture-james"]'),
('p_fx_marie', 'p_fx_robert', 'parent', NULL, 0.9, 'confirmed', '["fixture-james"]'),
('p_fx_marie', 'p_fx_catherine', 'parent', NULL, 0.9, 'confirmed', '["fixture-james"]'),
('p_fx_helen', 'p_fx_michael', 'parent', NULL, 0.97, 'confirmed', '["fixture-helen"]'),
('p_fx_helen', 'p_fx_kevin', 'parent', NULL, 0.97, 'confirmed', '["fixture-helen"]'),
('p_fx_gerald', 'p_fx_kevin', 'parent', NULL, 0.85, 'confirmed', '["fixture-helen"]'),
-- generation 3 -> 4
('p_fx_john', 'p_fx_sarah', 'parent', NULL, 0.9, 'confirmed', '["fixture-donald"]'),
('p_fx_john', 'p_fx_ian', 'parent', NULL, 0.9, 'confirmed', '["fixture-donald"]'),
('p_fx_linda', 'p_fx_sarah', 'parent', NULL, 0.9, 'confirmed', '["fixture-donald"]'),
('p_fx_linda', 'p_fx_ian', 'parent', NULL, 0.9, 'confirmed', '["fixture-donald"]'),
('p_fx_maryellen', 'p_fx_owen', 'parent', NULL, 0.9, 'confirmed', '["fixture-donald"]'),
('p_fx_maryellen', 'p_fx_kate', 'parent', NULL, 0.9, 'confirmed', '["fixture-donald"]'),
('p_fx_peter', 'p_fx_owen', 'parent', NULL, 0.9, 'confirmed', '["fixture-donald"]'),
('p_fx_peter', 'p_fx_kate', 'parent', NULL, 0.9, 'confirmed', '["fixture-donald"]'),
('p_fx_james', 'p_fx_liam', 'parent', NULL, 0.97, 'confirmed', '["fixture-james"]'),
('p_fx_james', 'p_fx_emma', 'parent', NULL, 0.97, 'confirmed', '["fixture-james"]'),
('p_fx_james', 'p_fx_tyler', 'parent', 'step', 0.95, 'confirmed', '["fixture-james"]'),
('p_fx_denise', 'p_fx_liam', 'parent', NULL, 0.9, 'confirmed', '["fixture-james"]'),
('p_fx_carol', 'p_fx_emma', 'parent', NULL, 0.8, 'confirmed', '["fixture-james"]'),
('p_fx_carol', 'p_fx_tyler', 'parent', NULL, 0.8, 'confirmed', '["fixture-james"]'),
-- spouses
(min('p_fx_angus','p_fx_flora'), max('p_fx_angus','p_fx_flora'), 'spouse', NULL, 0.95, 'confirmed', '["fixture-donald"]'),
(min('p_fx_remi','p_fx_yvonne'), max('p_fx_remi','p_fx_yvonne'), 'spouse', NULL, 0.85, 'confirmed', '["fixture-james"]'),
(min('p_fx_donald','p_fx_marie'), max('p_fx_donald','p_fx_marie'), 'spouse', NULL, 0.97, 'confirmed', '["fixture-donald","fixture-james"]'),
(min('p_fx_donald','p_fx_helen'), max('p_fx_donald','p_fx_helen'), 'spouse', NULL, 0.98, 'confirmed', '["fixture-donald","fixture-helen"]'),
(min('p_fx_helen','p_fx_gerald'), max('p_fx_helen','p_fx_gerald'), 'spouse', 'former', 0.8, 'confirmed', '["fixture-helen"]'),
(min('p_fx_john','p_fx_linda'), max('p_fx_john','p_fx_linda'), 'spouse', NULL, 0.95, 'confirmed', '["fixture-donald"]'),
(min('p_fx_maryellen','p_fx_peter'), max('p_fx_maryellen','p_fx_peter'), 'spouse', NULL, 0.95, 'confirmed', '["fixture-donald"]'),
(min('p_fx_james','p_fx_carol'), max('p_fx_james','p_fx_carol'), 'spouse', NULL, 0.97, 'confirmed', '["fixture-donald","fixture-james"]'),
(min('p_fx_james','p_fx_denise'), max('p_fx_james','p_fx_denise'), 'spouse', 'former', 0.7, 'confirmed', '["fixture-james"]'),
(min('p_fx_anne','p_fx_dale'), max('p_fx_anne','p_fx_dale'), 'spouse', 'partner', 0.75, 'confirmed', '["fixture-donald"]'),
-- siblings stated directly (others are implied by shared parents)
(min('p_fx_donald','p_fx_ruth'), max('p_fx_donald','p_fx_ruth'), 'sibling', NULL, 0.97, 'confirmed', '["fixture-donald","fixture-ruth"]'),
(min('p_fx_ruth','p_fx_thomas'), max('p_fx_ruth','p_fx_thomas'), 'sibling', NULL, 0.9, 'confirmed', '["fixture-ruth"]'),
(min('p_fx_donald','p_fx_thomas'), max('p_fx_donald','p_fx_thomas'), 'sibling', NULL, 0.45, 'possible', '["fixture-ruth"]'),
(min('p_fx_marie','p_fx_alcide'), max('p_fx_marie','p_fx_alcide'), 'sibling', NULL, 0.5, 'possible', '["fixture-james"]'),
(min('p_fx_michael','p_fx_kevin'), max('p_fx_michael','p_fx_kevin'), 'sibling', 'half', 0.9, 'confirmed', '["fixture-helen"]'),
(min('p_fx_robert','p_fx_anne'), max('p_fx_robert','p_fx_anne'), 'sibling', NULL, 0.9, 'confirmed', '["fixture-james"]');

-- ---------------------------------------------------------------------------
-- proof levels and evidence (migrations/0005_relationship_evidence.sql).
-- Every fixture link gets its rel_id; a few get an explicit proof level, so
-- the rest exercise the fallback (confirmed -> probable, possible -> possible).
-- Covers all five levels, obituary and external sources, contradicting
-- evidence and proof arguments. Records outside the archive are invented and
-- point at example.org.

UPDATE relationships SET rel_id = 'r_846886391f5a159d', proof_level = 'proven', proof_argument = 'Donald''s own notice names Angus as his father, and the 1925 birth registration names the same parents. Two independent records agree; nothing contradicts them.' WHERE person_a = 'p_fx_angus' AND person_b = 'p_fx_donald' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_ad5e76e05465320e', proof_level = 'proven', proof_argument = NULL WHERE person_a = 'p_fx_flora' AND person_b = 'p_fx_donald' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_19e7b08d623bbf4d', proof_level = 'probable', proof_argument = NULL WHERE person_a = 'p_fx_angus' AND person_b = 'p_fx_ruth' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_669e7ac24ad4d2be', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_flora' AND person_b = 'p_fx_ruth' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_145130a96216d613', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_remi' AND person_b = 'p_fx_marie' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_34cef5a90890eea8', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_yvonne' AND person_b = 'p_fx_marie' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_88fe1ef50b997fee', proof_level = 'possible', proof_argument = 'Alcide appears in Rémi Savoie''s household in the 1931 census, but the relationship column is illegible: he may be a son, a nephew or a boarder. No notice names him as Rémi''s son.' WHERE person_a = 'p_fx_remi' AND person_b = 'p_fx_alcide' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_db9ed4587226024c', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_donald' AND person_b = 'p_fx_john' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_0ee302dcfc6a5562', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_donald' AND person_b = 'p_fx_maryellen' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_9e399bf9b0c76120', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_donald' AND person_b = 'p_fx_james' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_1bbc6a01a332ad50', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_donald' AND person_b = 'p_fx_anne' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_dab30bb38100b0f5', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_donald' AND person_b = 'p_fx_robert' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_5db919f9cc54bc0e', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_donald' AND person_b = 'p_fx_catherine' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_93f520b68642b3f8', proof_level = 'proven', proof_argument = 'Donald''s notice names Michael as his son; Helen''s notice, written by a different informant eleven years later, names Michael MacTavish as her son and Donald as her husband. The two notices agree.' WHERE person_a = 'p_fx_donald' AND person_b = 'p_fx_michael' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_c1e4c15ea371403b', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_donald' AND person_b = 'p_fx_kevin' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_19c34226d144f784', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_marie' AND person_b = 'p_fx_john' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_dc7174ed4b3e35cb', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_marie' AND person_b = 'p_fx_maryellen' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_cb8429ed0af5a08d', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_marie' AND person_b = 'p_fx_james' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_dffd10808a5f62c7', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_marie' AND person_b = 'p_fx_anne' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_3e50fdf43083dcba', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_marie' AND person_b = 'p_fx_robert' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_ec20fe0f65c08b17', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_marie' AND person_b = 'p_fx_catherine' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_82734309ab57489e', proof_level = 'probable', proof_argument = NULL WHERE person_a = 'p_fx_helen' AND person_b = 'p_fx_michael' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_73dd63388ce8189e', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_helen' AND person_b = 'p_fx_kevin' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_428d1e73162de632', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_gerald' AND person_b = 'p_fx_kevin' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_a23f25d8567f9123', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_john' AND person_b = 'p_fx_sarah' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_d3d61c98d1393a2a', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_john' AND person_b = 'p_fx_ian' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_6f54fb76787bd7f3', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_linda' AND person_b = 'p_fx_sarah' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_de57380a5c586365', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_linda' AND person_b = 'p_fx_ian' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_e55ec055da7e4ee0', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_maryellen' AND person_b = 'p_fx_owen' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_99089b023aebdb88', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_maryellen' AND person_b = 'p_fx_kate' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_c1e54ddf99e20033', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_peter' AND person_b = 'p_fx_owen' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_8e1deea4a39d3470', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_peter' AND person_b = 'p_fx_kate' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_afeca2ce3c5abc9b', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_james' AND person_b = 'p_fx_liam' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_14f7437c628a6ede', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_james' AND person_b = 'p_fx_emma' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_98443e52d15fcfc3', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_james' AND person_b = 'p_fx_tyler' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_9c237aafb1aa917d', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_denise' AND person_b = 'p_fx_liam' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_8b8d281b6de44553', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_carol' AND person_b = 'p_fx_emma' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_77b3e49e46bae574', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_carol' AND person_b = 'p_fx_tyler' AND type = 'parent';
UPDATE relationships SET rel_id = 'r_1e1a841f301956c4', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_angus' AND person_b = 'p_fx_flora' AND type = 'spouse';
UPDATE relationships SET rel_id = 'r_d8e1cfa4b3e2e392', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_remi' AND person_b = 'p_fx_yvonne' AND type = 'spouse';
UPDATE relationships SET rel_id = 'r_0d8485952369dfc9', proof_level = 'proven', proof_argument = NULL WHERE person_a = 'p_fx_donald' AND person_b = 'p_fx_marie' AND type = 'spouse';
UPDATE relationships SET rel_id = 'r_249c28ea9d92b5b4', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_donald' AND person_b = 'p_fx_helen' AND type = 'spouse';
UPDATE relationships SET rel_id = 'r_00a83e91e0da306a', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_gerald' AND person_b = 'p_fx_helen' AND type = 'spouse';
UPDATE relationships SET rel_id = 'r_817f5af4922c038b', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_john' AND person_b = 'p_fx_linda' AND type = 'spouse';
UPDATE relationships SET rel_id = 'r_9fa5dc0021f2e29e', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_maryellen' AND person_b = 'p_fx_peter' AND type = 'spouse';
UPDATE relationships SET rel_id = 'r_d92ba971fee82b9e', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_carol' AND person_b = 'p_fx_james' AND type = 'spouse';
UPDATE relationships SET rel_id = 'r_dad6bbed34ad71d5', proof_level = 'disproven', proof_argument = 'James''s notice names Denise only as the mother of his son Liam, never as his wife, and no marriage of James and Denise is registered. The former-marriage link was a misreading; it is removed, and Denise stays linked as Liam''s mother.' WHERE person_a = 'p_fx_denise' AND person_b = 'p_fx_james' AND type = 'spouse';
UPDATE relationships SET rel_id = 'r_b51c39695782293d', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_anne' AND person_b = 'p_fx_dale' AND type = 'spouse';
UPDATE relationships SET rel_id = 'r_b9fcb234f43c207d', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_donald' AND person_b = 'p_fx_ruth' AND type = 'sibling';
UPDATE relationships SET rel_id = 'r_3c848e07eab908d2', proof_level = 'probable', proof_argument = NULL WHERE person_a = 'p_fx_ruth' AND person_b = 'p_fx_thomas' AND type = 'sibling';
UPDATE relationships SET rel_id = 'r_ef1751c755a164eb', proof_level = 'unproven', proof_argument = 'Ruth''s notice names a brother Thomas, but Donald''s own notice lists only his sister Ruth, and the 1931 census of Angus MacTavish''s household shows Donald and Ruth with no Thomas. Thomas may be a half-brother or a brother-in-law. Left unproven until a birth or baptism record is found.' WHERE person_a = 'p_fx_donald' AND person_b = 'p_fx_thomas' AND type = 'sibling';
UPDATE relationships SET rel_id = 'r_7a892a83a69143ff', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_alcide' AND person_b = 'p_fx_marie' AND type = 'sibling';
UPDATE relationships SET rel_id = 'r_963d7319814e5d31', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_kevin' AND person_b = 'p_fx_michael' AND type = 'sibling';
UPDATE relationships SET rel_id = 'r_6c57d0b52ecdc7e0', proof_level = NULL, proof_argument = NULL WHERE person_a = 'p_fx_anne' AND person_b = 'p_fx_robert' AND type = 'sibling';

INSERT INTO relationship_evidence (rel_id, source_type, obituary_id, citation, url, quote, verdict, source_class, information, evidence, added_by, added_at) VALUES
('r_846886391f5a159d', 'obituary', 'fixture-donald', '"Donald "Donnie" MacTavish," obituary, Riverbend Funeral Home (fixture), 4 March 2008.', NULL, 'he was the son of the late Angus and Flora (Doucet) MacTavish', 'supports', 'authored', 'secondary', 'direct', 'resolver', '2026-12-10T00:00:00Z'),
('r_846886391f5a159d', 'vital_record', NULL, 'New Brunswick, birth registration, Donald MacTavish, 14 June 1925, Chatham, Northumberland County; father Angus MacTavish, mother Flora Doucet (fictional fixture record).', 'https://example.org/fixture/panb/birth/1925-donald-mactavish', 'Father: Angus MacTavish. Mother: Flora Doucet.', 'supports', 'original', 'primary', 'direct', 'research agent', '2026-12-10T00:00:00Z'),
('r_ad5e76e05465320e', 'obituary', 'fixture-donald', '"Donald "Donnie" MacTavish," obituary, Riverbend Funeral Home (fixture), 4 March 2008.', NULL, 'he was the son of the late Angus and Flora (Doucet) MacTavish', 'supports', 'authored', 'secondary', 'direct', 'resolver', '2026-12-10T00:00:00Z'),
('r_ad5e76e05465320e', 'vital_record', NULL, 'New Brunswick, birth registration, Donald MacTavish, 14 June 1925, Chatham, Northumberland County; father Angus MacTavish, mother Flora Doucet (fictional fixture record).', 'https://example.org/fixture/panb/birth/1925-donald-mactavish', 'Father: Angus MacTavish. Mother: Flora Doucet.', 'supports', 'original', 'primary', 'direct', 'research agent', '2026-12-10T00:00:00Z'),
('r_19e7b08d623bbf4d', 'obituary', 'fixture-ruth', '"Ruth Ward," obituary, Riverbend Funeral Home (fixture), 10 October 2015.', NULL, 'She was the daughter of the late Angus and Flora MacTavish.', 'supports', 'authored', 'secondary', 'direct', 'resolver', '2026-12-10T00:00:00Z'),
('r_93f520b68642b3f8', 'obituary', 'fixture-donald', '"Donald "Donnie" MacTavish," obituary, Riverbend Funeral Home (fixture), 4 March 2008.', NULL, 'his children … Catherine Daley of Nelson and Michael of Miramichi', 'supports', 'authored', 'primary', 'direct', 'resolver', '2026-12-10T00:00:00Z'),
('r_93f520b68642b3f8', 'obituary', 'fixture-helen', '"Helen MacTavish," obituary, Riverbend Funeral Home (fixture), 22 May 2019.', NULL, 'predeceased by her husband Donald MacTavish. She is survived by her sons Kevin Hachey of Moncton and Michael MacTavish of Miramichi', 'supports', 'authored', 'primary', 'indirect', 'judge agent', '2026-12-10T00:00:00Z'),
('r_82734309ab57489e', 'obituary', 'fixture-helen', '"Helen MacTavish," obituary, Riverbend Funeral Home (fixture), 22 May 2019.', NULL, 'her sons Kevin Hachey of Moncton and Michael MacTavish of Miramichi', 'supports', 'authored', 'primary', 'direct', 'resolver', '2026-12-10T00:00:00Z'),
('r_88fe1ef50b997fee', 'census', NULL, '1931 Census of Canada, Northumberland County, New Brunswick, Neguac, household of Rémi Savoie: Alcide Savoie, age 1, relationship illegible (fictional fixture record).', 'https://example.org/fixture/lac/census-1931/neguac-savoie', NULL, 'supports', 'original', 'undetermined', 'indirect', 'research agent', '2026-12-10T00:00:00Z'),
('r_0d8485952369dfc9', 'obituary', 'fixture-donald', '"Donald "Donnie" MacTavish," obituary, Riverbend Funeral Home (fixture), 4 March 2008.', NULL, 'He was predeceased by his first wife Marie (Savoie) MacTavish.', 'supports', 'authored', 'primary', 'direct', 'resolver', '2026-12-10T00:00:00Z'),
('r_0d8485952369dfc9', 'obituary', 'fixture-james', '"James "Jim" MacTavish," obituary, Riverbend Funeral Home (fixture), 31 August 2020.', NULL, 'He was predeceased by his parents Donald and Marie MacTavish.', 'supports', 'authored', 'secondary', 'indirect', 'resolver', '2026-12-10T00:00:00Z'),
('r_0d8485952369dfc9', 'cemetery', NULL, 'St. Michael''s Cemetery (fixture), Chatham, New Brunswick, MacTavish headstone: "Donald MacTavish 1925–2008 / his wife Marie Savoie 1928–1975" (fictional fixture record).', 'https://example.org/fixture/cemetery/st-michaels/mactavish', 'Donald MacTavish 1925–2008 / his wife Marie Savoie 1928–1975', 'supports', 'original', 'secondary', 'direct', 'research agent', '2026-12-10T00:00:00Z'),
('r_ef1751c755a164eb', 'obituary', 'fixture-ruth', '"Ruth Ward," obituary, Riverbend Funeral Home (fixture), 10 October 2015.', NULL, 'She leaves her brother Thomas MacTavish of Bathurst … She was predeceased by her brother Donald.', 'supports', 'authored', 'primary', 'indirect', 'resolver', '2026-12-10T00:00:00Z'),
('r_ef1751c755a164eb', 'obituary', 'fixture-donald', '"Donald "Donnie" MacTavish," obituary, Riverbend Funeral Home (fixture), 4 March 2008.', NULL, 'and his sister Ruth Ward', 'contradicts', 'authored', 'primary', 'negative', 'judge agent', '2026-12-10T00:00:00Z'),
('r_ef1751c755a164eb', 'census', NULL, '1931 Census of Canada, Northumberland County, New Brunswick, Chatham, household of Angus MacTavish: Angus, Flora, Donald (5), Ruth (3); no Thomas (fictional fixture record).', 'https://example.org/fixture/lac/census-1931/chatham-mactavish', NULL, 'contradicts', 'original', 'primary', 'negative', 'research agent', '2026-12-10T00:00:00Z'),
('r_3c848e07eab908d2', 'obituary', 'fixture-ruth', '"Ruth Ward," obituary, Riverbend Funeral Home (fixture), 10 October 2015.', NULL, 'She leaves her brother Thomas MacTavish of Bathurst', 'supports', 'authored', 'primary', 'direct', 'resolver', '2026-12-10T00:00:00Z'),
('r_dad6bbed34ad71d5', 'obituary', 'fixture-james', '"James "Jim" MacTavish," obituary, Riverbend Funeral Home (fixture), 31 August 2020.', NULL, 'his children Liam (mother Denise Arsenault) and Emma', 'contradicts', 'authored', 'primary', 'negative', 'judge agent', '2026-12-10T00:00:00Z');
