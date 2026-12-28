// The page is one story: a messenger carries a letter from PLGK across the planet to you.
// `side` keeps the chapter text opposite the planet. One entry per chapter, keyed by the section's data-scene.
export const chapters = [
  { scene: 'hero', side: 'l', title: ['PLGK', 'Portfolio'], line: 'There is a letter to deliver. The messenger just woke up.', speech: "Hi! I'm the PLGK messenger. Click anywhere and I'll walk there." },
  { scene: 'about', side: 'l', title: ['The', 'writer'], line: 'Before we set off, meet the one who wrote it.', speech: 'The letter is from Kiet, a coder who loves building worlds.' },
  { scene: 'work', side: 'l', title: ['Eight', 'worlds'], line: 'Eight worlds, all built to be explored.', speech: "Hover a project name to take a peek!", touch: 'Tap a project name to open it!' },
  { scene: 'caps', side: 'l', title: ['The', 'road'], line: 'The road between those worlds is paved with skills.', speech: null },
  { scene: 'platforms', side: 'r', title: ['The', 'cities'], line: 'Further out are the big cities, where thousands of people work every day.', speech: 'Out there are some seriously big enterprise systems.' },
  { scene: 'retro', side: 'l', title: ['The', 'archive'], line: 'Every world was recorded, and still plays on the iPad on my desk.', speech: null },
  { scene: 'graphic', side: 'l', title: ['The', 'sketches'], line: 'Between the trips, a few drawings happened.', speech: 'Kiet draws too. Have a look on Behance.' },
  { scene: 'contact', side: 'c', title: ['Your', 'letter'], line: 'The journey ends here. This letter is for you.', speech: 'Special delivery! Go on, open it.' },
]
export const chapterOf = (scene) => chapters.findIndex((c) => c.scene === scene)
