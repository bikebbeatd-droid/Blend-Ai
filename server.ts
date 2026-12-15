import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '25mb' }));

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function handleGeminiError(res: express.Response, err: unknown, context: string) {
  const errorObj = err as { status?: number; message?: string; code?: string };
  const message = errorObj?.message || String(err);
  const status = errorObj?.status || 500;
  console.error(`[AI ${context}]`, message);

  let userMessage = `AI request failed (${context}): ${message}`;
  let setupRequired = false;

  if (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|PERMISSION_DENIED|API key/i.test(message)
  ) {
    setupRequired = true;
    userMessage =
      'Gemini API key is missing or invalid. Please check GEMINI_API_KEY in Settings > Secrets, or use the local procedural generator below.';
  } else if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(message)) {
    userMessage =
      'Gemini API rate limit or quota exceeded. Please try again shortly or use the local procedural generator below.';
  }

  return res.status(status >= 400 && status < 600 ? status : 500).json({
    ok: false,
    setupRequired,
    error: userMessage,
  });
}

// 1. Real AI API Connection Status
app.get('/api/ai/status', (_req, res) => {
  const client = getGeminiClient();
  if (!client) {
    return res.json({
      available: false,
      model: 'gemini-4-hydrogen',
      reason: 'GEMINI_API_KEY is not configured in server environment secrets.',
    });
  }
  return res.json({
    available: true,
    model: 'gemini-4-hydrogen',
    reason: 'Connected to Gemini API via secure server proxy.',
  });
});

// 2. AI Text-to-3D / Image-to-3D / Character / Environment Multi-Part Blueprint Synthesis
const blueprintSchema = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    category: { type: 'string' },
    description: { type: 'string' },
    recommendedEnvironment: {
      type: 'string',
      enum: ['studio', 'sunset', 'night', 'daylight', 'void'],
    },
    parts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          primitive: {
            type: 'string',
            enum: ['box', 'sphere', 'cylinder', 'cone', 'torus', 'capsule', 'icosahedron'],
          },
          dimensions: {
            type: 'array',
            items: { type: 'number' },
            description: '3 numbers [width/radius, height/tube, depth]',
          },
          position: {
            type: 'array',
            items: { type: 'number' },
            description: '3 numbers [x, y, z] in meters, resting above y=0',
          },
          rotationDeg: {
            type: 'array',
            items: { type: 'number' },
            description: '3 numbers [rx, ry, rz] in degrees',
          },
          scale: {
            type: 'array',
            items: { type: 'number' },
            description: '3 numbers [sx, sy, sz]',
          },
          material: {
            type: 'object',
            properties: {
              color: { type: 'string', description: 'Hex color like #cc2222' },
              metalness: { type: 'number' },
              roughness: { type: 'number' },
              emissive: { type: 'string' },
              emissiveIntensity: { type: 'number' },
              opacity: { type: 'number' },
              clearcoat: { type: 'number' },
              preset: {
                type: 'string',
                enum: [
                  'custom',
                  'wood',
                  'metal',
                  'glass',
                  'plastic',
                  'stone',
                  'concrete',
                  'fabric',
                  'gold',
                  'chrome',
                ],
              },
            },
            required: ['color', 'metalness', 'roughness'],
          },
        },
        required: ['name', 'primitive', 'dimensions', 'position', 'rotationDeg', 'scale', 'material'],
      },
    },
  },
  required: ['title', 'category', 'description', 'parts'],
};

app.post('/api/ai/generate-3d', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      ok: false,
      setupRequired: true,
      error:
        'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets, or use the manual procedural builder.',
    });
  }

  try {
    const { prompt, mode = 'text-to-3d', imageBase64, imageMimeType, detailLevel = 'high' } =
      req.body || {};

    if (!prompt && !imageBase64) {
      return res.status(400).json({ ok: false, error: 'Prompt or reference image is required.' });
    }

    const partRange = detailLevel === 'high' ? '10 to 20' : '6 to 12';
    const sysInstruction = `You are a senior 3D technical artist and procedural geometry architect.
Convert the user's request (and optional reference image) into a cohesive, grounded, multi-part 3D model blueprint for Three.js.
Rules:
1. Build ${partRange} carefully proportioned parts forming primary silhouette, secondary mechanical/anatomical structures, and accent details.
2. Coordinate system: +Y is UP, ground plane is at y = 0. Ensure the lowest bottom edge of the model touches y = 0 cleanly (nothing floating or sunk below y=0).
3. Use realistic relative dimensions (around 1.5m to 5m total span).
4. For 'cylinder' and 'cone', dimensions = [radiusTopOrRadius, height, radialSegmentsOrRadiusBottom]. For 'sphere'/'icosahedron', dimensions = [radius, widthSegments, heightSegments]. For 'torus', dimensions = [radius, tubeRadius, radialSegments]. For 'capsule', dimensions = [radius, length, 8]. For 'box', dimensions = [width, height, depth].
5. Vary roughness and metalness meaningfully across parts (e.g. matte rubber tires roughness 0.85 vs clearcoat car paint roughness 0.15 metalness 0.8 vs tinted glass opacity 0.45).
6. Mode context: ${mode}.`;

    const inputBlocks: Array<Record<string, unknown>> = [];
    if (imageBase64 && typeof imageBase64 === 'string') {
      const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
      inputBlocks.push({
        type: 'image',
        mime_type: imageMimeType || 'image/png',
        data: cleanBase64,
      });
    }
    inputBlocks.push({
      type: 'text',
      text: prompt
        ? `Generate a detailed 3D assembly blueprint for: ${prompt}`
        : 'Analyze this reference image and reconstruct it as a detailed multi-part 3D model blueprint.',
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: inputBlocks.length === 1 && !imageBase64 ? (inputBlocks[0].text as string) : (inputBlocks as any),
      system_instruction: sysInstruction,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: blueprintSchema as any,
      },
      store: false,
    });

    const jsonText = interaction.output_text?.trim();
    if (!jsonText) {
      throw new Error('Empty blueprint response from Gemini API.');
    }
    const blueprint = JSON.parse(jsonText);
    return res.json({ ok: true, blueprint });
  } catch (err) {
    return handleGeminiError(res, err, 'generate-3d');
  }
});

// 3. AI Material & Procedural Texture Generator
app.post('/api/ai/generate-material', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      ok: false,
      setupRequired: true,
      error:
        'GEMINI_API_KEY is not configured. Configure it in Settings > Secrets, or choose a built-in realistic material preset.',
    });
  }

  try {
    const { prompt } = req.body || {};
    if (!prompt) {
      return res.status(400).json({ ok: false, error: 'Material prompt is required.' });
    }

    const materialSchema = {
      type: 'object',
      properties: {
        name: { type: 'string' },
        preset: {
          type: 'string',
          enum: ['custom', 'wood', 'metal', 'glass', 'plastic', 'stone', 'concrete', 'fabric', 'gold', 'chrome'],
        },
        color: { type: 'string' },
        metalness: { type: 'number' },
        roughness: { type: 'number' },
        opacity: { type: 'number' },
        transparent: { type: 'boolean' },
        emissive: { type: 'string' },
        emissiveIntensity: { type: 'number' },
        clearcoat: { type: 'number' },
        ior: { type: 'number' },
        transmission: { type: 'number' },
        proceduralPattern: {
          type: 'object',
          properties: {
            pattern: {
              type: 'string',
              enum: ['wood', 'marble', 'concrete', 'fabric', 'metal_brushed', 'carbon', 'scales', 'brick', 'circuit', 'checker'],
            },
            primaryColor: { type: 'string' },
            secondaryColor: { type: 'string' },
            accentColor: { type: 'string' },
            scale: { type: 'number' },
            bumpStrength: { type: 'number' },
          },
          required: ['pattern', 'primaryColor', 'secondaryColor', 'scale', 'bumpStrength'],
        },
      },
      required: ['name', 'preset', 'color', 'metalness', 'roughness', 'proceduralPattern'],
    };

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: `Design a physically accurate PBR material and procedural texture specification for: "${prompt}"`,
      system_instruction:
        'You are a PBR shader and look-development artist. Return realistic Three.js MeshPhysicalMaterial values and a procedural texture pattern configuration.',
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: materialSchema as any,
      },
      store: false,
    });

    const materialSpec = JSON.parse(interaction.output_text?.trim() || '{}');
    return res.json({ ok: true, material: materialSpec });
  } catch (err) {
    return handleGeminiError(res, err, 'generate-material');
  }
});

// 4. AI Object Enhancement / Mesh Optimization Advice + Actions
app.post('/api/ai/enhance-object', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      ok: false,
      setupRequired: true,
      error: 'GEMINI_API_KEY is not configured.',
    });
  }

  try {
    const { objectSummary, task = 'enhance' } = req.body || {};
    const enhanceSchema = {
      type: 'object',
      properties: {
        summary: { type: 'string' },
        materialUpdates: {
          type: 'object',
          properties: {
            color: { type: 'string' },
            metalness: { type: 'number' },
            roughness: { type: 'number' },
            clearcoat: { type: 'number' },
            emissive: { type: 'string' },
            emissiveIntensity: { type: 'number' },
          },
        },
        recommendedModifiers: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: {
                type: 'string',
                enum: ['subdivision', 'bevel', 'smooth', 'decimate', 'solidify'],
              },
              reason: { type: 'string' },
              levels: { type: 'number' },
              ratio: { type: 'number' },
              bevelAmount: { type: 'number' },
              iterations: { type: 'number' },
            },
            required: ['type', 'reason'],
          },
        },
        detailParts: blueprintSchema.properties.parts,
      },
      required: ['summary', 'recommendedModifiers'],
    };

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: `Task: ${task}. Selected 3D object summary: ${JSON.stringify(objectSummary)}`,
      system_instruction:
        task === 'optimize'
          ? 'Analyze the mesh vertex/face count and recommend decimate/smooth modifiers for real-time mobile & WebGL optimization.'
          : 'Enhance this 3D object by recommending realistic PBR material refinements, bevel/subdivision modifiers, and 2-6 complementary detail sub-parts positioned accurately around it.',
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: enhanceSchema as any,
      },
      store: false,
    });

    const result = JSON.parse(interaction.output_text?.trim() || '{}');
    return res.json({ ok: true, result });
  } catch (err) {
    return handleGeminiError(res, err, 'enhance-object');
  }
});

// 5. Context-Aware AI Modeling Assistant Chat
app.post('/api/ai/assistant', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      ok: false,
      setupRequired: true,
      error:
        'GEMINI_API_KEY is not configured in Settings > Secrets. Add your key to enable the AI Assistant.',
    });
  }

  try {
    const { message, sceneContext, history = [] } = req.body || {};
    if (!message) {
      return res.status(400).json({ ok: false, error: 'Message is required.' });
    }

    const assistantSchema = {
      type: 'object',
      properties: {
        reply: { type: 'string' },
        actions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: {
                type: 'string',
                enum: [
                  'generate_3d_model',
                  'add_primitive',
                  'update_material',
                  'add_light',
                  'add_camera',
                  'set_environment',
                  'animate_object',
                  'transform_object',
                  'apply_modifier',
                ],
              },
              label: { type: 'string' },
              payload: {
                type: 'object',
                properties: {
                  prompt: { type: 'string' },
                  primitive: { type: 'string' },
                  name: { type: 'string' },
                  color: { type: 'string' },
                  metalness: { type: 'number' },
                  roughness: { type: 'number' },
                  opacity: { type: 'number' },
                  transparent: { type: 'boolean' },
                  transmission: { type: 'number' },
                  preset: { type: 'string' },
                  lightType: { type: 'string' },
                  intensity: { type: 'number' },
                  environmentPreset: { type: 'string' },
                  animationType: { type: 'string' },
                  durationFrames: { type: 'number' },
                  position: { type: 'array', items: { type: 'number' } },
                  rotationDeg: { type: 'array', items: { type: 'number' } },
                  scale: { type: 'array', items: { type: 'number' } },
                  modifierType: { type: 'string' },
                },
              },
            },
            required: ['type', 'label', 'payload'],
          },
        },
      },
      required: ['reply', 'actions'],
    };

    const sysInstruction = `You are the embedded AI 3D Modeling Assistant inside 3D AI Studio (a Blender-style WebGL 3D creation platform).
You inspect the live scene state and respond concisely with helpful guidance AND executable scene actions whenever the user asks to create, modify, light, texture, animate, or set up a camera/environment.
Action guide:
- "Create a red sports car" / complex object -> action type "generate_3d_model" with payload { prompt: "red sports car" }.
- "Add a cube/sphere/torus/cone/cylinder/plane" -> "add_primitive" with payload { primitive: "cube" }.
- "Make the object metallic / realistic glass / gold / wood" -> "update_material" with payload { preset, color, metalness, roughness, opacity, transparent, transmission }.
- "Add a camera" -> "add_camera" with payload { name: "Scene Camera" }.
- "Add a spot light / point light" -> "add_light" with payload { lightType: "spot", intensity: 2, color: "#fff5e0" }.
- "Create a sunset environment" -> "set_environment" with payload { environmentPreset: "sunset" }.
- "Animate this object rotating / bouncing / orbiting" -> "animate_object" with payload { animationType: "rotate_y" | "bounce" | "orbit", durationFrames: 120 }.
- "Explain how to model a house" -> provide clear step-by-step Blender/3D AI Studio modeling instructions in "reply" with actions: [].`;

    const historyText = Array.isArray(history)
      ? history
          .slice(-6)
          .map((m: { role: string; text: string }) => `${m.role}: ${m.text}`)
          .join('\n')
      : '';

    const fullInput = `Current Scene Context:
${JSON.stringify(sceneContext || {})}

Recent Conversation:
${historyText}

User Request: ${message}`;

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: fullInput,
      system_instruction: sysInstruction,
      generation_config: { thinking_level: 'low' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: assistantSchema as any,
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
    return res.json({
      ok: true,
      reply: parsed.reply || 'Done.',
      actions: Array.isArray(parsed.actions) ? parsed.actions : [],
    });
  } catch (err) {
    return handleGeminiError(res, err, 'assistant');
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`3D AI Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
