export function formatToolPrompt(
  { type, id, ...fields }: { type: string; id: string; [key: string]: string | number },
  content: string,
) {
  const header = Object.entries({ type, id, ...fields })
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join("\n");
  return `---\n${header}\n---\n${content}`;
}
