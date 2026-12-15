/**
 * Editorial sermon fallback for the public detail design while the CMS
 * sermon archive is being connected. Real published sermons always win.
 */
import type {
  PublicSermonDetailDto,
  PublicSermonDto,
  PublicSermonSeoDto,
} from '@shared/cms';

const SITE = 'https://uci.example.org';

const seo = (slug: string, title: string, description: string): PublicSermonSeoDto => ({
  title,
  description,
  canonicalUrl: `${SITE}/sermones/${slug}`,
  ogImageUrl: null,
});

const preacher = (displayName: string) => ({
  id: `preacher-${displayName.toLowerCase().replace(/\s+/g, '-')}`,
  displayName,
  role: 'Predicador',
  photoUrl: null,
});

type SampleInput = {
  slug: string;
  title: string;
  scriptureReference: string;
  scriptureText: string;
  preacherName: string;
  date: string;
  durationMinutes: number;
  description: string;
  series?: string | null;
  featured?: boolean;
};

function makeSermon(input: SampleInput): PublicSermonDto {
  return {
    id: `sermon-${input.slug}`,
    slug: input.slug,
    title: input.title,
    description: input.description,
    scriptureReference: input.scriptureReference,
    scriptureText: input.scriptureText,
    preacherName: input.preacherName,
    preacher: preacher(input.preacherName),
    sermonDate: input.date,
    series: input.series
      ? {
          id: `series-${input.series.toLowerCase().replace(/\s+/g, '-')}`,
          name: input.series,
          slug: input.series.toLowerCase().replace(/\s+/g, '-'),
          coverImageUrl: null,
        }
      : null,
    topics: [],
    coverImageUrl: null,
    coverImageAlt: null,
    video: null,
    audioUrl: null,
    notesContent: `1. La fe no es solo una idea: se hace visible en la manera en que vivimos y servimos.
2. Dios nos llama a confiar en Él en cada circunstancia, incluso cuando no entendemos el camino.
3. La comunidad de fe nos ayuda a permanecer firmes y a recordar las promesas de Dios.

Aplicación personal: identifica un paso concreto de obediencia para esta semana y compártelo con alguien de confianza.`,
    content: [
      { type: 'paragraph', text: input.description },
      {
        type: 'heading',
        level: 3,
        text: 'Una fe que se demuestra',
      },
      {
        type: 'paragraph',
        text: 'La Palabra de Dios nos invita a vivir una fe activa, una fe que se apoya en Sus promesas y se expresa en amor, servicio y perseverancia.',
      },
      {
        type: 'list',
        ordered: false,
        items: [
          'Escucha y medita la Palabra cada día.',
          'Confía en Dios en medio de la prueba.',
          'Sirve a tu comunidad con amor práctico.',
        ],
      },
      {
        type: 'quote',
        text: input.scriptureText,
        cite: input.scriptureReference,
      },
    ],
    notesUrl: null,
    durationMinutes: input.durationMinutes,
    featured: input.featured ?? false,
    publishedAt: `${input.date}T15:00:00.000Z`,
    updatedAt: `${input.date}T15:00:00.000Z`,
    seo: seo(input.slug, `${input.title} | Sermones UCI`, input.description),
  };
}

const baseSermons: PublicSermonDto[] = [
  makeSermon({
    slug: 'de-la-sombra-a-la-gloria',
    title: 'De la sombra a la gloria',
    scriptureReference: 'Juan 11:4',
    scriptureText: 'Esta enfermedad no es para muerte, sino para la gloria de Dios.',
    preacherName: 'Juan',
    date: '2026-08-31',
    durationMinutes: 42,
    description:
      'Un mensaje sobre la esperanza de Cristo, que nos llama a salir de la oscuridad y caminar en Su luz.',
    series: 'Caminando en fe',
    featured: true,
  }),
  makeSermon({
    slug: 'la-fe-que-vence',
    title: 'La fe que vence',
    scriptureReference: 'Marcos 5:36',
    scriptureText: 'No temas, cree solamente.',
    preacherName: 'Juan',
    date: '2026-08-24',
    durationMinutes: 38,
    description:
      'La fe que permanece firme aun en medio de la prueba y nos acerca al corazón de Dios.',
    series: 'Caminando en fe',
  }),
  makeSermon({
    slug: 'el-proposito-de-dios',
    title: 'El propósito de Dios',
    scriptureReference: 'Jeremías 29:11',
    scriptureText: 'Porque yo sé los pensamientos que tengo acerca de vosotros.',
    preacherName: 'Ana Torres',
    date: '2026-08-17',
    durationMinutes: 36,
    description:
      'Dios tiene un propósito de esperanza para cada vida, incluso cuando no alcanzamos a verlo.',
    series: 'Caminando en fe',
  }),
  makeSermon({
    slug: 'no-te-rindas',
    title: 'No te rindas',
    scriptureReference: 'Gálatas 6:9',
    scriptureText: 'No nos cansemos, pues, de hacer bien.',
    preacherName: 'Juan',
    date: '2026-08-10',
    durationMinutes: 40,
    description:
      'Un llamado a perseverar y a confiar en que Dios sostiene cada paso del camino.',
    series: 'Caminando en fe',
  }),
  makeSermon({
    slug: 'cuando-avanzar-exige-soltar',
    title: 'Cuando avanzar exige soltar',
    scriptureReference: '2 Reyes 3:16-20',
    scriptureText: 'Y dijo: Así ha dicho Jehová: Haced en este valle muchos estanques.',
    preacherName: 'Carlos Méndez',
    date: '2026-08-03',
    durationMinutes: 44,
    description:
      'Avanzar muchas veces requiere soltar aquello que nos impide recibir lo nuevo de Dios.',
    series: 'Caminando en fe',
  }),
  makeSermon({
    slug: 'una-vida-de-oracion',
    title: 'Una vida de oración',
    scriptureReference: '1 Tesalonicenses 5:17',
    scriptureText: 'Orad sin cesar.',
    preacherName: 'Ana Torres',
    date: '2026-07-27',
    durationMinutes: 39,
    description:
      'La oración no es una práctica aislada: es una conversación viva con Dios que transforma todo.',
    series: 'Caminando en fe',
  }),
  makeSermon({
    slug: 'la-fe-que-obra',
    title: 'La fe que obra (9B1)',
    scriptureReference: 'Santiago 2:14-26',
    scriptureText: 'La fe sin obras es muerta.',
    preacherName: 'Pastor de Verificación',
    date: '2026-04-12',
    durationMinutes: 42,
    description:
      'Un mensaje de verificación sobre la fe que se demuestra con obras.',
    series: 'Serie de verificación 9B1',
    featured: true,
  }),
];

const bySlug = new Map(baseSermons.map((sermon) => [sermon.slug, sermon]));

export const sampleSermons: PublicSermonDto[] = baseSermons;

export const sampleSermonBySlug = (slug: string): PublicSermonDetailDto | null => {
  const sermon = bySlug.get(slug);
  if (!sermon) return null;
  const related = baseSermons
    .filter((candidate) => candidate.slug !== sermon.slug)
    .slice(0, 3);
  return { ...sermon, related };
};
