// Read TypeScript data as syntax. Game code and callbacks are never evaluated.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { execFileSync } = require('node:child_process');

const [tree, parserPath, eligiblePokemon, eligibleItems, output] = process.argv.slice(2);
const ts = require(path.resolve(parserPath));
const revision = '362d3972f02ecc7a1cf69de7d4415e37754202df';
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const id = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const raw = {};
const inventory = {};
const hooks = [];
const duplicates = [];

function read(file, exported) {
  const buffer = execFileSync('git', ['-C', tree, 'show', `${revision}:${file}`], { maxBuffer: 64 * 1024 * 1024 });
  raw[file] = hash(buffer);
  const source = ts.createSourceFile(file, buffer.toString('utf8'), ts.ScriptTarget.Latest, true);
  if (source.parseDiagnostics.length) throw Error(`Invalid syntax in ${file}`);
  const declaration = source.statements.filter(ts.isVariableStatement)
    .flatMap(statement => [...statement.declarationList.declarations])
    .find(entry => entry.name.getText(source) === exported);
  if (!declaration?.initializer) throw Error(`Missing ${exported} in ${file}`);
  const objects = {};
  inventory[file] = objects;
  function unknown(node, location) {
    const line = 1 + source.getLineAndCharacterOfPosition(node.getStart(source)).line;
    hooks.push({ file, line, path: location.join('.'), kind: ts.SyntaxKind[node.kind] });
    return { $source: `${file}:${line}`, $kind: ts.SyntaxKind[node.kind] };
  }
  function value(node, location) {
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isNumericLiteral(node)) return Number(node.text);
    if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) return -Number(node.operand.text);
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (node.kind === ts.SyntaxKind.NullKeyword) return null;
    if (ts.isArrayLiteralExpression(node)) return node.elements.map((e, i) => value(e, [...location, String(i)]));
    if (!ts.isObjectLiteralExpression(node)) return unknown(node, location);
    const fields = Object.create(null);
    for (const property of node.properties) {
      const key = property.name && (ts.isIdentifier(property.name) || ts.isStringLiteralLike(property.name) || ts.isNumericLiteral(property.name)) ? property.name.text : null;
      if (key === null) {
        unknown(property, [...location, '$unknown']);
        continue;
      }
      if (Object.hasOwn(fields, key)) duplicates.push({ file, path: [...location, key].join('.') });
      fields[key] = ts.isPropertyAssignment(property) ? value(property.initializer, [...location, key]) : unknown(property, [...location, key]);
    }
    if (location.length === 1) objects[location[0]] = Object.keys(fields).sort();
    return fields;
  }
  const parsed = value(declaration.initializer, []);
  if (!Array.isArray(parsed) && parsed && !parsed.$kind) {
    for (const [key, entry] of Object.entries(parsed)) if (!Object.hasOwn(objects, key)) objects[key] = entry === null ? ['$deleted'] : ['$value'];
  }
  return parsed;
}

function merge(base, overrides) {
  const result = { ...base };
  for (const [key, data] of Object.entries(overrides)) {
    if (data === null) delete result[key];
    else if (data.inherit) {
      const { inherit, ...fields } = data;
      result[key] = { ...base[key], ...fields };
    } else result[key] = data;
  }
  return result;
}

const base = (file, symbol) => read(`data/${file}.ts`, symbol);
const mod = (file, symbol) => read(`data/mods/champions/${file}.ts`, symbol);
const dex = base('pokedex', 'Pokedex');
const tiers = merge(base('formats-data', 'FormatsData'), mod('formats-data', 'FormatsData'));
const learnsets = merge(base('learnsets', 'Learnsets'), mod('learnsets', 'Learnsets'));
const moves = merge(base('moves', 'Moves'), mod('moves', 'Moves'));
const items = merge(base('items', 'Items'), mod('items', 'Items'));
const abilities = merge(base('abilities', 'Abilities'), mod('abilities', 'Abilities'));
const natures = base('natures', 'Natures');
const types = base('typechart', 'TypeChart');
const aliases = base('aliases', 'Aliases');
const conditions = merge(base('conditions', 'Conditions'), mod('conditions', 'Conditions'));
const rulesets = merge(base('rulesets', 'Rulesets'), mod('rulesets', 'Rulesets'));
const scripts = mod('scripts', 'Scripts');
const formats = read('config/formats.ts', 'Formats').filter(row => row.name?.includes('Champions') && row.name?.includes('Reg M-D'));

const pokemonHtml = fs.readFileSync(eligiblePokemon);
const itemHtml = fs.readFileSync(eligibleItems);
const pokemon = JSON.parse(pokemonHtml.toString('utf8').match(/const pokemons = (\[.*?\]);/s)[1]);
const itemNames = [...itemHtml.toString('utf8').matchAll(/<p>・([^<]+)<\/p>/g)].map(match => match[1]);
if (!pokemon.length || !itemNames.length) throw Error('Empty official eligibility list');

const formNames = {
  '0128-001': 'taurospaldeacombat', '0128-002': 'taurospaldeablaze', '0128-003': 'taurospaldeaaqua',
  '0479-000': 'rotom', '0479-001': 'rotomheat', '0479-002': 'rotomwash', '0479-003': 'rotomfrost', '0479-004': 'rotomfan', '0479-005': 'rotommow',
  '0658-001': 'greninjabond', '0666-018': 'vivillonpokeball', '0670-005': 'floetteeternal',
  '0678-000': 'meowstic', '0678-001': 'meowsticf',
  '0711-000': 'gourgeist', '0711-001': 'gourgeistsmall', '0711-002': 'gourgeistlarge', '0711-003': 'gourgeistsuper',
  '0745-000': 'lycanroc', '0745-001': 'lycanrocmidnight', '0745-002': 'lycanrocdusk',
  '0849-000': 'toxtricity', '0849-001': 'toxtricitylowkey', '0876-000': 'indeedee', '0876-001': 'indeedeef',
  '0902-000': 'basculegion', '0902-001': 'basculegionf', '0978-000': 'tatsugiri', '0978-001': 'tatsugiridroopy', '0978-002': 'tatsugiristretchy',
  '0931-002': 'squawkabillyyellow',
};
const eligible = pokemon.map(([code, flag, name]) => {
  const clean = name.replace(/ \((Alolan|Galarian|Hisuian) Form\)$/, (_, form) => '-' + { Alolan: 'Alola', Galarian: 'Galar', Hisuian: 'Hisui' }[form]);
  return { code, flag, name, id: formNames[code] ?? id(clean) };
});

function movePool(form) {
  const seen = new Set();
  const pool = {};
  let current = form;
  while (current && dex[current] && !seen.has(current)) {
    seen.add(current);
    const row = dex[current];
    const set = learnsets[current]?.learnset;
    for (const [move, sources] of Object.entries(set ?? {})) {
      if (Array.isArray(sources) && sources.some(source => /^9[ML]/.test(String(source))) && moves[move] && !moves[move].isNonstandard) {
        if (!pool[move]) pool[move] = current;
      }
    }
    if (!set) {
      const origin = id(row.changesFrom || row.baseSpecies);
      current = origin && origin !== current ? origin : id(row.prevo);
    } else if (row.prevo) current = '';
    else if (row.changesFrom && row.baseSpecies !== 'Kyurem') current = id(row.changesFrom);
    else {
      const baseRow = dex[id(row.baseSpecies)];
      if (baseRow?.prevo) {
        let parent = baseRow;
        while (parent.prevo && dex[id(parent.prevo)]) parent = dex[id(parent.prevo)];
        current = id(parent.name);
      } else current = '';
    }
  }
  return pool;
}

const registration = new Set(eligible.map(row => row.id));
const officialItems = itemNames.map(name => ({ name, id: id(name) }));
const held = new Set(officialItems.map(row => row.id));
const species = {};
for (const [form, row] of Object.entries(dex)) {
  const tier = tiers[form] ?? {};
  const changesFrom = id(row.changesFrom || row.baseSpecies);
  const requiredItems = [...(row.requiredItems ?? []), ...(row.requiredItem ? [row.requiredItem] : [])].map(id);
  const namedMega = row.forme?.startsWith('Mega') && requiredItems.some(item => held.has(item));
  const attainable = registration.has(changesFrom) && (namedMega || Boolean(row.battleOnly && !row.isNonstandard && !tier.isNonstandard));
  const activationFrom = (Array.isArray(row.battleOnly) ? row.battleOnly : [row.battleOnly || changesFrom]).map(id);
  species[form] = { name: row.name, national_number: row.num, base: id(row.baseSpecies || row.name), types: row.types?.map(id), stats: row.baseStats, weight_kg: row.weightkg, gender: row.gender ?? null, gender_ratio: row.genderRatio ?? null, ability_slots: Object.fromEntries(Object.entries(row.abilities ?? {}).map(([slot, ability]) => [slot, id(ability)])), required_items: requiredItems, changes_from: changesFrom || null, activation_from: activationFrom, battle_only: Boolean(row.battleOnly), available: !(row.isNonstandard || tier.isNonstandard || tier.tier === 'Illegal'), registration: registration.has(form), attainable, moves: registration.has(form) || attainable ? movePool(form) : {} };
}
// Preserve the actual source values alongside explicit runtime fields.
for (const row of Object.values(moves)) if (typeof row.pp === 'number') row.champions_pp = Math.min(20, row.pp);
const snapshot = { schema: 1, revision, parser: `typescript@${ts.version}`, sources: raw, inventory, hooks, duplicates, species, moves, items, abilities, natures, types, aliases, conditions, rulesets, formats, script_fields: Object.keys(scripts), official: { pokemon: eligible, items: officialItems, pokemon_sha256: hash(pokemonHtml), items_sha256: hash(itemHtml) } };
const bytes = Buffer.from(JSON.stringify(snapshot) + '\n');
fs.writeFileSync(output, zlib.gzipSync(bytes, { level: 9 }));
console.log(JSON.stringify({ revision, sha256: hash(fs.readFileSync(output)), species: Object.keys(species).length, eligible_species: eligible.length, eligible_items: officialItems.length, hooks: hooks.length, duplicates: duplicates.length, unmapped_species: eligible.filter(row => !species[row.id]), unmapped_items: officialItems.filter(row => !items[row.id]) }));
