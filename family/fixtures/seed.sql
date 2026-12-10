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
