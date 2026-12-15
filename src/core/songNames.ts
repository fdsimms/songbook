/**
 * The name a new song starts with: a few random words ("Quiet Amber Harbor") in place of "Untitled
 * song", so two songs that don't have a real title yet can still be told apart in the list. Pure:
 * `random` is a parameter so a test can pin the pick.
 */

const MOODS = [
  'Quiet', 'Restless', 'Gentle', 'Wild', 'Lazy', 'Bright', 'Hollow', 'Golden', 'Slow', 'Tender',
  'Distant', 'Sleepy', 'Crooked', 'Lonely', 'Happy', 'Salty', 'Faded', 'Secret', 'Lucky', 'Soft',
  'Windy', 'Dusty', 'Wandering', 'Sunny', 'Midnight', 'Shy', 'Loud', 'Warm', 'Ragged', 'Sweet',
];

const COLORS = [
  'Amber', 'Blue', 'Copper', 'Crimson', 'Ivory', 'Jade', 'Violet', 'Scarlet', 'Silver', 'Teal',
  'Rusty', 'Pink', 'Indigo', 'Orange', 'Olive', 'Coral', 'Gray', 'Lilac', 'Mustard', 'Plum',
  'Green', 'Yellow', 'Peach', 'Navy', 'Maroon', 'Tan', 'Cobalt', 'Rose', 'Black', 'White',
];

const THINGS = [
  'Harbor', 'Lantern', 'Porch', 'Train', 'River', 'Kettle', 'Compass', 'Orchard', 'Window', 'Bicycle',
  'Mountain', 'Station', 'Garden', 'Ladder', 'Mirror', 'Bridge', 'Ocean', 'Piano', 'Candle', 'Highway',
  'Meadow', 'Postcard', 'Lighthouse', 'Blanket', 'Canyon', 'Ferry', 'Attic', 'Fox', 'Sparrow', 'Moon',
];

const pick = <T,>(list: readonly T[], random: () => number): T => list[Math.min(list.length - 1, Math.floor(random() * list.length))];

/** Three random words as a title: a mood, a color and a thing. */
export function randomSongName(random: () => number = Math.random): string {
  return `${pick(MOODS, random)} ${pick(COLORS, random)} ${pick(THINGS, random)}`;
}

/** Whether a title is one `randomSongName` could have made, so it can give way to a first line. */
export function isRandomSongName(title: string): boolean {
  const [mood, color, thing, ...rest] = title.trim().split(/\s+/);
  return rest.length === 0 && MOODS.includes(mood ?? '') && COLORS.includes(color ?? '') && THINGS.includes(thing ?? '');
}
