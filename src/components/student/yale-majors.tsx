/**
 * Yale College majors, offered as suggestions under the major field. The field stays free text, so a student can
 * still type a major that isn't here or a double major. Names as Yale Admissions lists them
 * (https://admissions.yale.edu/majors, read Dec 2026; the catalog was down). Update the list when Yale adds a major.
 */
export const YALE_MAJORS = [
  "African Studies", "American Studies", "Anthropology", "Applied Mathematics", "Applied Physics", "Archaeological Studies",
  "Architecture", "Art", "Astronomy", "Astrophysics", "Biomedical Engineering", "Black Studies", "Chemical Engineering",
  "Chemistry", "Classical Civilization", "Classics", "Cognitive Science", "Comparative Literature", "Computer Science",
  "Computer Science and Economics", "Computer Science and Mathematics", "Computer Science and Psychology",
  "Computing and Linguistics", "Computing and the Arts", "Earth and Planetary Sciences", "East Asian Languages & Literatures",
  "East Asian Studies", "Ecology & Evolutionary Biology", "Economics", "Economics & Mathematics", "Electrical Engineering",
  "Electrical Engineering & Computer Science", "English", "Environmental Engineering", "Environmental Studies",
  "Ethics, Politics & Economics", "Ethnicity, Race & Migration", "Film and Media Studies", "French", "German Studies",
  "Global Affairs", "Greek, Ancient and Modern", "History", "History of Art", "History of Science, Medicine, and Public Health",
  "Humanities", "Italian Studies", "Jewish Studies", "Latin American Studies", "Linguistics", "Mathematics",
  "Mathematics & Philosophy", "Mathematics & Physics", "Mechanical Engineering", "Modern Middle East Studies",
  "Molecular Biophysics & Biochemistry", "Molecular, Cellular, & Developmental Biology", "Music",
  "Near Eastern Languages & Civilizations", "Neuroscience", "Philosophy", "Physics", "Physics & Geosciences",
  "Physics & Philosophy", "Political Science", "Portuguese", "Psychology", "Religious Studies", "Russian",
  "Russian, East European, and Eurasian Studies", "Sociology", "South Asian Studies", "Spanish", "Special Divisional Major",
  "Statistics and Data Science", "Theater, Dance, and Performance Studies", "Urban Studies",
  "Women’s, Gender, & Sexuality Studies",
] as const;

/** The suggestion list. Point an input at it with `list={id}`. */
export function YaleMajorList({ id }: { id: string }) {
  return (
    <datalist id={id}>
      {YALE_MAJORS.map((m) => <option key={m} value={m} />)}
    </datalist>
  );
}
