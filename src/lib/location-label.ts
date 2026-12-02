/**
 * "Zurich, District Zurich, Zurich, Switzerland" (a geocoder's full path) reads
 * as "Zurich, Switzerland": the place and the country, nothing in between.
 *
 * Applied where a place is shown (the profile line, the location field) and
 * where one is picked (what the picker hands the form), never to stored rows
 * in bulk: a row saved with the long form is shown short and kept as it is.
 */
export function shortLocationLabel(label: string): string {
  const parts = label
    .split(',')
    .map(part => part.trim())
    .filter(Boolean);
  return parts.length > 2 ? `${parts[0]}, ${parts[parts.length - 1]}` : parts.join(', ');
}
