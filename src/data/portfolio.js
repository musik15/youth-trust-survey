// The portfolio page: edit this file to add, remove or reorder projects. The texts live in src/i18n/*.js under
// land.p.<id> (name, tag, text); the link labels under land.link.<key>.
export const GITHUB = "https://github.com/musik15";

export const PROJECTS = [
  {
    id: "platform",
    featured: true,
    status: "live", // live | course | prototype | idea
    stack: ["React", "Vite", "Supabase", "PostgreSQL"],
    links: [
      { key: "try", href: "#/my", primary: true },
      { key: "code", href: "https://github.com/musik15/youth-trust-survey", external: true },
    ],
  },
  {
    id: "trust",
    status: "course",
    stack: ["React", "PostgreSQL", "Python"],
    links: [{ key: "take", href: "#/youth-trust", primary: true }],
  },
  {
    id: "teamup",
    status: "prototype",
    stack: ["Firebase"],
    links: [],
  },
  {
    id: "doomscroll",
    status: "idea",
    stack: ["iOS", "Android"],
    links: [],
  },
];
