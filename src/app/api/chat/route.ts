import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { cerebrasClient, CEREBRAS_MODEL } from "@/lib/cerebras";
import { addMemory, searchMemory } from "@/lib/memory";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { message, conversationId } = await req.json();

    if (!message || !conversationId) {
      return NextResponse.json(
        { error: "Message and conversationId are required" },
        { status: 400 }
      );
    }

    // Verify conversation belongs to user
    const conversation = await prisma.conversation.findFirst({
      where: { id: conversationId, userId: user.id },
    });

    if (!conversation) {
      return NextResponse.json(
        { error: "Conversation not found" },
        { status: 404 }
      );
    }

    // Save user message
    await prisma.message.create({
      data: {
        role: "user",
        content: message,
        conversationId,
      },
    });

    // Get conversation history
    const history = await prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: "asc" },
      take: 50,
    });

    // Search mem0 for relevant memories
    let memoryContext = "";
    try {
      const memories = await searchMemory(message, user.id);
      if (memories && Array.isArray(memories) && memories.length > 0) {
        const memoryTexts = memories
          .map((m: { memory?: string }) => m.memory)
          .filter(Boolean)
          .slice(0, 5);
        if (memoryTexts.length > 0) {
          memoryContext = `\n\nRelevant memories about this user:\n${memoryTexts.join("\n")}`;
        }
      }
    } catch (e) {
      console.error("Memory search failed:", e);
    }

    // Build messages for LLM
    const systemMessage = `You are a helpful, friendly AI assistant. You remember previous conversations with the user and use that context to provide personalized responses. Be conversational, helpful, and concise.${memoryContext}`;

    const llmMessages: { role: "system" | "user" | "assistant"; content: string }[] = [
      { role: "system", content: systemMessage },
      ...history.map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      })),
    ];

    // Call Cerebras LLM
    const completion = await cerebrasClient.chat.completions.create({
      model: CEREBRAS_MODEL,
      messages: llmMessages,
      max_tokens: 1024,
      temperature: 0.7,
    });

    const assistantMessage =
      completion.choices[0]?.message?.content || "I'm sorry, I couldn't generate a response.";

    // Save assistant message
    const savedMessage = await prisma.message.create({
      data: {
        role: "assistant",
        content: assistantMessage,
        conversationId,
      },
    });

    // Update conversation title if it's the first message
    if (history.length <= 1) {
      const title =
        message.length > 50 ? message.substring(0, 50) + "..." : message;
      await prisma.conversation.update({
        where: { id: conversationId },
        data: { title },
      });
    }

    // Update conversation timestamp
    await prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    // Store conversation in mem0 memory (non-blocking)
    addMemory(
      [
        { role: "user", content: message },
        { role: "assistant", content: assistantMessage },
      ],
      user.id
    ).catch((e) => console.error("Memory add failed:", e));

    return NextResponse.json({
      message: {
        id: savedMessage.id,
        role: "assistant",
        content: assistantMessage,
        createdAt: savedMessage.createdAt,
      },
    });
  } catch (error) {
    console.error("Chat error:", error);
    return NextResponse.json(
      { error: "Failed to process chat message" },
      { status: 500 }
    );
  }
}
