import MemoryClient from "mem0ai";

const memoryClient = new MemoryClient({
  apiKey: process.env.MEM0_API_KEY || "",
});

export async function addMemory(
  messages: { role: "user" | "assistant"; content: string }[],
  userId: string
) {
  try {
    await memoryClient.add(messages, { user_id: userId });
  } catch (error) {
    console.error("Failed to add memory:", error);
  }
}

export async function searchMemory(query: string, userId: string) {
  try {
    const results = await memoryClient.search(query, {
      api_version: "v2",
      filters: {
        OR: [{ user_id: userId }],
      },
    });
    return results;
  } catch (error) {
    console.error("Failed to search memory:", error);
    return [];
  }
}
