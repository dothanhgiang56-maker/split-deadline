function detailHref(section: string, id: string): string {
  const encoded = encodeURIComponent(id);
  return process.env.NEXT_PUBLIC_GITHUB_PAGES === "true"
    ? `/${section}/detail/?id=${encoded}`
    : `/${section}/${encoded}`;
}

export const projectHref = (id: string) => detailHref("plans", id);
export const lessonHref = (id: string) => detailHref("lessons", id);
export const quizHref = (id: string) => detailHref("quizzes", id);
