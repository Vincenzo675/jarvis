const axios = require("axios");
const { ELEVENLABS } = require("../../config");

const BASE = "https://api.elevenlabs.io";
let elevenLabsVoiceCache = null;

async function getElevenLabsVoices() {
  if (elevenLabsVoiceCache) return elevenLabsVoiceCache;
  try {
    const { data } = await axios.get(`${BASE}/v2/voices`, {
      headers: { "xi-api-key": ELEVENLABS },
      params: { page_size: 100 },
    });
    const voices = {};
    for (const v of data.voices) {
      const key = v.name.split(/[\s-]/)[0].toLowerCase();
      voices[key] = v.voice_id;
    }
    elevenLabsVoiceCache = voices;
    return voices;
  } catch (error) {
    return {};
  }
}

const LAURA_FALLBACK_VOICE_ID = "FGY2WhTYpPnrIDTdsKH5";

async function elevenlabs(match) {
  try {
    if (!ELEVENLABS || !match) return false;

    const text = match.trim();
    if (!text) return false;

    const voices = await getElevenLabsVoices();
    const voiceId = voices["laura"] || LAURA_FALLBACK_VOICE_ID;

    const response = await axios({
      method: "POST",
      url: `${BASE}/v1/text-to-speech/${voiceId}/stream`,
      params: {
        output_format: "mp3_44100_128",
      },
      data: {
        text,
        model_id: "eleven_multilingual_v2",
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
          style: 0,
          use_speaker_boost: true,
        },
      },
      headers: {
        Accept: "audio/mpeg",
        "xi-api-key": ELEVENLABS,
        "Content-Type": "application/json",
      },
      responseType: "arraybuffer",
    });

    return response.data ? Buffer.from(response.data) : false;
  } catch (error) {
    return false;
  }
}

module.exports = { elevenlabs, getElevenLabsVoices };
