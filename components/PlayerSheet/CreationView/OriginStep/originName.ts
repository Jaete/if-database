export const originName = (city: { slug: string; name: string }) =>
  city.slug === 'andarilho' ? `${city.name}, sem reino fixo` : city.name;
