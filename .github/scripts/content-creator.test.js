const fs = require('fs');
const os = require('os');
const path = require('path');
const { FormError, contentPath, createContent, isWithdrawal, saveContent, withdrawContent } = require('./content-creator');

// The content goes last, as the panel sends it.
const send = (kind, { content = '', ...fields }, file = 'nuevo') => [`<!-- archivo: ${file} tipo: ${kind} enviado: 2030-01-01 -->`, ...Object.entries({ ...fields, content }).map(([id, value]) => `### ${id}\n\n${value}`)].join('\n\n');
const ARTICLE = { title: 'La casa "roja"', description: 'Una casa.', category: 'Oficio', content: 'Hola.' };
const create = (fields, kind = 'articulo', file) => createContent(send(kind, fields, file), { defaultDate: '2030-01-01', issueNumber: 7 });

describe('a new post', () => {
  it('has the fields that its kind asks for', () => {
    expect(create({ ...ARTICLE, date: '2029-05-06', image: 'images/a.jpg' })).toMatchObject({
      filename: 'content/articulos/2029-05-06-la-casa-roja.md',
      content: '+++\ntitle = "La casa \\"roja\\""\ndescription = "Una casa."\ndate = 2029-05-06\n\n[extra]\nsource_issue = 7\ncategory = "Oficio"\nimage = "images/a.jpg"\n+++\n\nHola.\n',
    });
  });

  it('keeps headings of the text that look like fields', () => {
    expect(create({ ...ARTICLE, content: 'Uno.\n\n### title\n\nDos.' }).content).toContain('title = "La casa');
    expect(create({ ...ARTICLE, content: 'Uno.\n\n### title\n\nDos.' }).content).toMatch(/Uno\.\n\n### title\n\nDos\.\n$/);
  });

  it.each([
    [{ ...ARTICLE, title: '' }, 'Falta un campo obligatorio: Título'], [{ ...ARTICLE, title: '¿?' }, 'letras o números'], [{ ...ARTICLE, category: 'Otra' }, 'elige una'],
    [{ ...ARTICLE, date: '2029-02-31' }, 'fecha'], [{ ...ARTICLE, image: '../../secreto' }, 'foto'], [{ ...ARTICLE, image: 'javascript:x' }, 'foto'],
  ])('is refused with %j', (fields, words) => expect(() => create(fields)).toThrow(words));

  it('needs a real address in a link', () => {
    const link = { title: 'Uno', description: 'Dos', source: 'Diario', url: 'javascript:alert(1)' };
    expect(() => create(link, 'enlace')).toThrow('https://');
    expect(create({ ...link, url: 'https://example.com' }, 'enlace').content).toContain('url = "https://example.com"');
  });

  it('needs a kind that the site has', () => {
    expect(() => create(ARTICLE, 'receta')).toThrow(FormError);
    expect(() => createContent('Hola')).toThrow(FormError);
    expect(() => create(ARTICLE, 'articulo', 'proyectos/2029-01-01-a.md')).toThrow('no puede cambiar de tipo');
  });
});

describe('a post on the site', () => {
  let root;
  const file = () => path.join(root, 'articulos/2029-01-01-vieja.md');
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'creator-'));
    for (const section of ['articulos', 'proyectos', 'prensa']) fs.mkdirSync(path.join(root, section));
    fs.writeFileSync(file(), '+++\ntitle = "Vieja"\ndescription = "B"\ndate = 2029-01-01\naliases = ["/a/"]\n\n[extra]\ncategory = "Taller"\nimage = "images/a.jpg"\nautora = "Ana"\n+++\n\nAntes.\n');
  });
  afterEach(() => fs.rmSync(root, { recursive: true }));
  const save = fields => saveContent(create(fields, 'articulo', 'articulos/2029-01-01-vieja.md'), fs, root);

  it('keeps its address and what the panel does not know, and loses what he emptied', () => {
    expect(save(ARTICLE)).toMatchObject({ updated: true, filename: file() });
    const text = fs.readFileSync(file(), 'utf8');
    expect(text).toContain('aliases = ["/a/"]');
    expect(text).toContain('autora = "Ana"');
    expect(text).not.toContain('image');
    expect(text).toMatch(/Hola\.\n$/);
    expect(fs.readdirSync(path.join(root, 'articulos'))).toHaveLength(1);
  });

  it('is found again by its issue, whatever its title', () => {
    save(ARTICLE);
    expect(saveContent(create({ ...ARTICLE, title: 'Otro' }), fs, root).filename).toBe(file());
  });

  it('is taken off and put back', () => {
    const body = '<!-- archivo: articulos/2029-01-01-vieja.md tipo: articulo enviado: x -->\n\nRetirado de la web.';
    expect(isWithdrawal(body)).toBe(true);
    withdrawContent(body, 7, fs, root);
    expect(fs.readFileSync(file(), 'utf8')).toContain('\ndraft = true\n');
    save(ARTICLE);
    expect(fs.readFileSync(file(), 'utf8')).not.toContain('draft');
  });

  it('is not made again when it is gone', () => {
    fs.rmSync(file());
    expect(() => save(ARTICLE)).toThrow('No encuentro');
  });
});

describe('a post is text, never a program', () => {
  const publish = content => create({ ...ARTICLE, content }).content;

  it.each([
    '{{ get_env(name="X") }}', '{{load_data(path="config.toml")}}', '{% set x = 1 %}', '{%- if true %}', '{# nota #}', '{{{% <media align="left"> %}',
    '{% <media align="{{ x }}"> %}', '{{ <youtube id="a" x={get_env(name="X")} /> }}', '```\n{{ x }}\n```', '<script>alert(1)</script>', '<SCRIPT src=//x>', 
    '<div>\n<script>x</script>\n</div>', '<img src=x onerror=alert(1)>', '<img src="x"onerror="alert(1)">', '<img/onerror=alert(1) src=x>', '<meta http-equiv=refresh content="0;url=//x">',
    '<iframe src="//x"></iframe>', '<svg><animate onbegin=alert(1)>', '<style>*{display:none}</style>', '<form action="//x">', '<javascript:alert(1)>', '[a](javascript:alert(1))', '[a](JaVa&#115;cript&colon;x)', '[a]: java\tscript:x', '<a href="data:text/html,x">a</a>', '<base href="//x">',
    'Hola <b <meta http-equiv=refresh content="0;url=//x">', '<https:<link rel=stylesheet href="//x">', '<b <style>*{}', '<x@<meta charset=x>', '<!-- <meta charset=x>', 
    '<a title=">" style="position:fixed">x</a>', '<div style="position:fixed">x</div>', '<div id="lightbox">x</div>', '<div class="lightbox">x</div>', '<a/style=x>',
    '{% <gallery id="g"> %}\nhttps://x.example/a.jpg" onclick="alert(1)\n{% </gallery> %}',
  ])('refuses %j', code => expect(() => publish(`Antes.\n\n${code}\n\nDespués.`)).toThrow('código'));

  it.each([
    '{% <media align="left"> %}\n![](/a.jpg)\n\nTexto\n{% </media> %}', '{% <gallery id="g-1"> %}\nimages/a.jpg\n{% </gallery> %}', '{{ <youtube id="a_B-1" /> }}',
    '<img width="10" alt="Una foto" src="/a.jpg" />', '<https://example.com>', '<div>algo</div>', 'De 3 < 5', 'Uno { dos } &#123;&#123; tres',
  ])('publishes %j', text => expect(publish(text)).toContain(text));

  it('leaves a sign that he typed as a sign', () => expect(publish('Un \\<script> escrito')).toContain('Un &lt;script> escrito'));

  it.each(['a<b', '<style', '<a title="<" style="x">'])('leaves the open sign of %j as a sign', text => expect(publish(text)).toContain(text.replace('<', '&lt;')));
});

describe('a concert', () => {
  const CONCERT = { date: '2029-05-06', city: 'Murcia', access: 'Público' };
  const concert = fields => create({ ...CONCERT, ...fields }, 'concierto');

  it('is called by its city and its place', () => {
    const { filename, content } = concert({ venue: 'Sala "Uno"', time: '21:30', price: '12.50' });
    expect(filename).toBe('content/conciertos/2029-05-06-murcia-sala-uno.md');
    expect(content).toContain('title = "Murcia, Sala \\"Uno\\""\ndescription = "Murcia, Sala \\"Uno\\""\n');
    expect(content).toContain('time = "21:30"');
    expect(concert({}).content).toContain('title = "Murcia"\n');
  });

  it.each([[{ time: '25:00' }, 'la hora no es válida'], [{ time: '21.30h' }, 'la hora no es válida'], [{ price: '12 €' }, 'solo un número'], [{ city: '' }, 'Ciudad'], [{ date: '' }, 'Fecha']])(
    'is refused with %j', (fields, words) => expect(() => concert(fields)).toThrow(words));
});

it.each(['Posdata: gracias', 'La base de data: nada'])('takes %j as a text', content => expect(create({ ...ARTICLE, content }).content).toContain(content));
it.each(['[a](data:text/html,x)', '[a]( <data:text/html,x>)', '[a]: data:text/html,x', '<data:text/html,x>', '[a](da&#116;a:text/html,x)', '[a](data\\:text/html,x)', '[a]: data\\:text/html,x', '[a](javascript\\:alert(1))', '[a]: javascript\\:alert(1)'])(
  'refuses the address of %j', content => expect(() => create({ ...ARTICLE, content })).toThrow('código'));

it('corrects a concert without losing the title that somebody wrote by hand', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'concert-'));
  fs.mkdirSync(path.join(root, 'conciertos'));
  const name = 'conciertos/2026-03-28-murcia.md';
  const correct = (title, description) => {
    fs.writeFileSync(path.join(root, name), `+++\ntitle = "${title}"\ndescription = "${description}"\ndate = 2026-03-28\n\n[extra]\ncity = "Murcia"\naccess = "Público"\nvenue = "Sala Uno"\n+++\n`);
    return saveContent(create({ date: '2026-03-28', city: 'Murcia', access: 'Público', venue: 'Sala Dos' }, 'concierto', name), fs, root).content;
  };
  expect(correct('Fin de gira', 'La última.')).toMatch(/title = "Fin de gira"\ndescription = "La última\."[\s\S]*venue = "Sala Dos"/);
  expect(correct('Murcia, Sala Uno', 'Murcia, Sala Uno')).toContain('title = "Murcia, Sala Dos"\ndescription = "Murcia, Sala Dos"');
  fs.rmSync(root, { recursive: true });
});

describe('two concerts in the same place', () => {
  let root;
  let before;
  beforeEach(() => {
    before = process.env.FOLIO_ROOT;
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'twice-'));
    fs.mkdirSync(path.join(root, 'content/conciertos'), { recursive: true });
    process.env.FOLIO_ROOT = root;
  });
  afterEach(() => {
    process.env.FOLIO_ROOT = before;
    fs.rmSync(root, { recursive: true });
  });
  const save = date => saveContent(createContent(send('concierto', { date, city: 'Murcia', access: 'Privado' }), { issueNumber: Number(date.slice(-2)) }), fs, path.join(root, 'content')).filename;

  it('have two addresses when the site keeps the dates', () => {
    fs.writeFileSync(path.join(root, 'zola.toml'), '[slugify]\npaths_keep_dates = true\n');
    expect([save('2029-05-06'), save('2029-05-07')].map(name => contentPath(name))).toEqual(['conciertos/2029-05-06-murcia/', 'conciertos/2029-05-07-murcia/']);
  });

  it('are refused in plain words when it does not, before they stop the build', () => {
    fs.writeFileSync(path.join(root, 'config.toml'), '');
    expect(contentPath(save('2029-05-06'))).toBe('conciertos/murcia/');
    expect(() => save('2029-05-07')).toThrow('Ya hay otro texto que se llama "Murcia"');
  });
});

describe('what a real author rarely writes', () => {
  it('a very long title makes a short name', () => expect(create({ ...ARTICLE, title: 'palabra '.repeat(40) }).filename.length).toBeLessThan(120));
  it('a pasted control character is left out', () => expect(create({ ...ARTICLE, title: 'La casa\u007f roja' }).content).toContain('title = "La casa roja"'));
  it('a year out of reach is refused', () => expect(() => create({ ...ARTICLE, date: '9999-12-31' })).toThrow('no es válida'));
});
