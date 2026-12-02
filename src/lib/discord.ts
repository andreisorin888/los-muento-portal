export async function postToDiscord(webhookUrl: string, content: string): Promise<void> {
  if (!webhookUrl) return;
  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    });
  } catch {
    // Discord push eșuat — nu blochează acțiunea principală
  }
}
