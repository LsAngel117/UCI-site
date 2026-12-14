/**
 * Editorial fallback for the stories design preview while the CMS stories and
 * portraits are being connected. These records are only used when the public
 * stories API is empty or unavailable; real published stories always win.
 */
import type { PublicStoryDetailDto } from '@shared/cms';

const SITE = 'https://uci.example.org';

const seo = (slug: string, title: string, description: string) => ({
  title,
  description,
  canonicalUrl: `${SITE}/historias/${slug}`,
  ogImageUrl: null,
});

export const sampleStories: PublicStoryDetailDto[] = [
  {
    id: 'story-maria-featured',
    slug: 'dios-nunca-dejo-de-estar-conmigo',
    title: 'Dios nunca dejó de estar conmigo',
    displayName: 'María Fernanda',
    quote:
      'Cuando pensé que todo estaba perdido, encontré una esperanza que no conocía.',
    fullStory: `Mi nombre es María Fernanda y quiero compartir cómo Dios ha transformado mi vida a través de esta iglesia.

Llegué a UCI en un momento muy difícil. Estaba atravesando problemas personales y sentía que no tenía fuerzas para continuar. Pero aquí encontré una comunidad que me recibió con amor, que oró conmigo y me recordó que Dios nunca me abandona.

Hoy puedo decir que mi vida ha cambiado. He aprendido a confiar, a orar y a caminar con Dios en cada paso. Gracias a UCI, tengo paz, propósito y una familia en la fe.

Invito a todos a que se acerquen, que no tengan miedo. Aquí siempre habrá un lugar para ti.`,
    coverImageUrl: null,
    coverImageAlt: null,
    date: '2025-04-12',
    featured: true,
    publishedAt: '2025-04-12T15:00:00.000Z',
    updatedAt: '2025-04-12T15:00:00.000Z',
    seo: seo(
      'dios-nunca-dejo-de-estar-conmigo',
      'Dios nunca dejó de estar conmigo | Historias UCI',
      'La historia de María Fernanda: una esperanza que no conocía.',
    ),
  },
  {
    id: 'story-andres',
    slug: 'dios-me-enseno-que-siempre-hay-esperanza',
    title: 'Dios me enseñó que siempre hay esperanza',
    displayName: 'Andrés Gómez',
    quote: 'Dios me enseñó que siempre hay esperanza.',
    fullStory:
      'Dios me enseñó que siempre hay esperanza. En medio de la dificultad encontré una comunidad que me acompañó y me ayudó a volver a confiar.',
    coverImageUrl: null,
    coverImageAlt: null,
    date: '2025-04-12',
    featured: false,
    publishedAt: '2025-04-12T15:00:00.000Z',
    updatedAt: '2025-04-12T15:00:00.000Z',
    seo: seo(
      'dios-me-enseno-que-siempre-hay-esperanza',
      'Dios me enseñó que siempre hay esperanza | Historias UCI',
      'La historia de Andrés Gómez.',
    ),
  },
  {
    id: 'story-laura',
    slug: 'comprendi-que-no-estaba-caminando-solo',
    title: 'Comprendí que no estaba caminando solo',
    displayName: 'Laura Hernández',
    quote: 'Comprendí que no estaba caminando solo.',
    fullStory:
      'Comprendí que no estaba caminando solo. Dios puso personas en mi camino que me recordaron que nunca estoy sola.',
    coverImageUrl: null,
    coverImageAlt: null,
    date: '2025-03-03',
    featured: false,
    publishedAt: '2025-03-03T15:00:00.000Z',
    updatedAt: '2025-03-03T15:00:00.000Z',
    seo: seo(
      'comprendi-que-no-estaba-caminando-solo',
      'Comprendí que no estaba caminando solo | Historias UCI',
      'La historia de Laura Hernández.',
    ),
  },
  {
    id: 'story-carlos',
    slug: 'incluso-en-los-momentos-dificiles-dios-estuvo-conmigo',
    title: 'Incluso en los momentos difíciles, Dios estuvo conmigo',
    displayName: 'Carlos Méndez',
    quote: 'Incluso en los momentos difíciles, Dios estuvo conmigo.',
    fullStory:
      'Incluso en los momentos difíciles, Dios estuvo conmigo. Aprendí a descansar en Su promesa y a caminar acompañado por mi familia de fe.',
    coverImageUrl: null,
    coverImageAlt: null,
    date: '2025-01-18',
    featured: false,
    publishedAt: '2025-01-18T15:00:00.000Z',
    updatedAt: '2025-01-18T15:00:00.000Z',
    seo: seo(
      'incluso-en-los-momentos-dificiles-dios-estuvo-conmigo',
      'Incluso en los momentos difíciles, Dios estuvo conmigo | Historias UCI',
      'La historia de Carlos Méndez.',
    ),
  },
  {
    id: 'story-maria-slug',
    slug: 'dios-me-enseno-que-siempre-hay-esperanza-maria',
    title: 'Dios me enseñó que siempre hay esperanza',
    displayName: 'María Fernanda',
    quote:
      'Cuando pensé que todo estaba perdido, encontré una familia en UCI y una esperanza que no conocía.',
    fullStory: `Mi nombre es María Fernanda y quiero compartir cómo Dios ha transformado mi vida a través de esta iglesia.

Llegué a UCI en un momento muy difícil. Estaba atravesando problemas personales y sentía que no tenía fuerzas para continuar. Pero aquí encontré una comunidad que me recibió con amor, que oró conmigo y me recordó que Dios nunca me abandona.

Hoy puedo decir que mi vida ha cambiado. He aprendido a confiar, a orar y a caminar con Dios en cada paso. Gracias a UCI, tengo paz, propósito y una familia en la fe.

Invito a todos a que se acerquen, que no tengan miedo. Aquí siempre habrá un lugar para ti.`,
    coverImageUrl: null,
    coverImageAlt: null,
    date: '2025-04-12',
    featured: false,
    publishedAt: '2025-04-12T15:00:00.000Z',
    updatedAt: '2025-04-12T15:00:00.000Z',
    seo: seo(
      'dios-me-enseno-que-siempre-hay-esperanza-maria',
      'Dios me enseñó que siempre hay esperanza | Historias UCI',
      'La historia de María Fernanda: una esperanza que no conocía.',
    ),
  },
];

export const sampleStoryBySlug = (slug: string) =>
  sampleStories.find((story) => story.slug === slug) ?? null;
