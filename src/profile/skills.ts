/** Canonical skill names. The model proposes names; this map folds the common variants deterministically. */

const ALIASES: Record<string, string> = {
  ts: "TypeScript", typescript: "TypeScript",
  js: "JavaScript", javascript: "JavaScript", "ecmascript": "JavaScript",
  "node": "Node.js", "nodejs": "Node.js", "node.js": "Node.js",
  "react": "React", "reactjs": "React", "react.js": "React",
  "react native": "React Native",
  "next": "Next.js", "nextjs": "Next.js", "next.js": "Next.js",
  "vue": "Vue", "vue.js": "Vue", "vuejs": "Vue",
  "python": "Python", "python3": "Python", "py": "Python",
  "swift": "Swift", "swiftui": "SwiftUI", "uikit": "UIKit", "appkit": "AppKit",
  "golang": "Go", "go": "Go",
  "rust": "Rust", "c++": "C++", "cpp": "C++", "c": "C", "c#": "C#", "csharp": "C#",
  "java": "Java", "kotlin": "Kotlin", "ruby": "Ruby", "rails": "Ruby on Rails", "ruby on rails": "Ruby on Rails",
  "sql": "SQL", "postgres": "PostgreSQL", "postgresql": "PostgreSQL", "mysql": "MySQL", "sqlite": "SQLite",
  "pytorch": "PyTorch", "torch": "PyTorch", "tensorflow": "TensorFlow", "jax": "JAX",
  "numpy": "NumPy", "pandas": "pandas", "scikit-learn": "scikit-learn", "sklearn": "scikit-learn",
  "cuda": "CUDA", "triton": "Triton",
  "llm": "LLM applications", "llms": "LLM applications", "large language models": "LLM applications",
  "llm applications": "LLM applications", "generative ai": "LLM applications", "genai": "LLM applications",
  "prompt engineering": "Prompt engineering",
  "machine learning": "Machine learning", "ml": "Machine learning",
  "deep learning": "Deep learning",
  "ai agents": "AI agents", "agents": "AI agents", "agentic systems": "AI agents", "llm agents": "AI agents",
  "evals": "Model evaluation", "llm evaluation": "Model evaluation", "model evaluation": "Model evaluation", "evaluation": "Model evaluation",
  "rag": "Retrieval-augmented generation", "retrieval augmented generation": "Retrieval-augmented generation", "retrieval-augmented generation": "Retrieval-augmented generation",
  "nlp": "Natural language processing", "natural language processing": "Natural language processing",
  "computer vision": "Computer vision", "cv": "Computer vision",
  "aws": "AWS", "gcp": "Google Cloud", "google cloud": "Google Cloud", "azure": "Azure",
  "docker": "Docker", "kubernetes": "Kubernetes", "k8s": "Kubernetes",
  "ci/cd": "CI/CD", "git": "Git", "github actions": "CI/CD",
  "rest": "API design", "rest api": "API design", "rest apis": "API design", "api design": "API design", "apis": "API design", "graphql": "GraphQL",
  "html": "HTML/CSS", "css": "HTML/CSS", "html/css": "HTML/CSS", "tailwind": "Tailwind CSS", "tailwindcss": "Tailwind CSS", "tailwind css": "Tailwind CSS",
  "figma": "Figma", "ui design": "UI design", "ux design": "UX design", "ui/ux": "UX design", "ux": "UX design", "ui/ux design": "UX design",
  "product design": "Product design", "interaction design": "Interaction design",
  "user research": "User research", "user interviews": "User research", "customer interviews": "User research", "customer discovery": "User research",
  "product management": "Product management", "pm": "Product management",
  "data analysis": "Data analysis", "data analytics": "Data analysis", "analytics": "Data analysis",
  "statistics": "Statistics", "statistical analysis": "Statistics", "statistical modeling": "Statistical modeling",
  "a/b testing": "A/B testing", "experimentation": "A/B testing",
  "financial modeling": "Financial modeling", "excel": "Excel", "spreadsheets": "Excel",
  "technical writing": "Technical writing", "writing": "Writing", "copywriting": "Copywriting",
  "sales": "Sales", "go-to-market": "Go-to-market", "gtm": "Go-to-market", "marketing": "Marketing", "growth": "Growth",
  "project management": "Project management", "leadership": "Team leadership", "team leadership": "Team leadership",
  "distributed systems": "Distributed systems", "systems programming": "Systems programming",
  "ios": "iOS development", "ios development": "iOS development", "macos": "macOS development", "macos development": "macOS development",
  "android": "Android development", "android development": "Android development",
  "web development": "Web development", "frontend": "Frontend development", "frontend development": "Frontend development",
  "backend": "Backend development", "backend development": "Backend development", "full-stack": "Full-stack development", "full stack": "Full-stack development",
  "windows drivers": "Windows driver development", "kernel-mode drivers": "Windows driver development", "win32": "Win32",
  "research": "Research", "academic research": "Research",
  "econometrics": "Econometrics", "causal inference": "Causal inference",
};

function titleish(s: string): string {
  const t = s.trim().replace(/\s+/g, " ");
  if (!t) return t;
  // Keep the model's casing when it has capitals inside (e.g. "WebGPU"); otherwise sentence case.
  if (/[A-Z]/.test(t.slice(1))) return t;
  return t[0].toUpperCase() + t.slice(1);
}

export function canonicalSkill(raw: string): string {
  const k = raw.trim().toLowerCase().replace(/\s+/g, " ").replace(/\.$/, "");
  if (!k) return "";
  if (ALIASES[k]) return ALIASES[k];
  const k2 = k.replace(/[-_]/g, " ");
  if (ALIASES[k2]) return ALIASES[k2];
  return titleish(raw);
}

/** Slug for keys and comparison. */
export function slug(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9+#]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Skills that say nothing on their own and should never become nodes. */
const VAGUE = new Set(
  ["software development", "programming", "coding", "problem solving", "communication", "teamwork", "collaboration", "hard work", "critical thinking",
   "attention to detail", "time management", "creativity", "innovation", "technology", "computers", "software", "engineering", "development", "building", "design thinking"].map((s) => s),
);

export function isVagueSkill(name: string): boolean {
  return VAGUE.has(name.trim().toLowerCase());
}
