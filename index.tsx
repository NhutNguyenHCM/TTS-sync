import { GoogleGenAI } from '@google/genai';

// DOM element references
const textInput = document.getElementById('text-input') as HTMLTextAreaElement;
const synthesizeButton = document.getElementById(
  'synthesize-button'
) as HTMLButtonElement;
const buttonText = synthesizeButton.querySelector(
  '.button-text'
) as HTMLSpanElement;
const spinner = synthesizeButton.querySelector('.spinner') as HTMLDivElement;
const voiceSelect = document.getElementById(
  'voice-select'
) as HTMLSelectElement;
const errorMessage = document.getElementById('error-message') as HTMLDivElement;

// Custom Audio Player Elements
const audioOutputContainer = document.querySelector(
  '.audio-output-container'
) as HTMLDivElement;
const audioPlayer = document.getElementById('audio-player') as HTMLAudioElement;
const playPauseButton = document.getElementById(
  'play-pause-button'
) as HTMLButtonElement;
const playIcon = playPauseButton.querySelector('.icon-play') as SVGElement;
const pauseIcon = playPauseButton.querySelector('.icon-pause') as SVGElement;
const seekSlider = document.getElementById('seek-slider') as HTMLInputElement;
const currentTimeDisplay = document.getElementById(
  'current-time'
) as HTMLSpanElement;
const totalDurationDisplay = document.getElementById(
  'total-duration'
) as HTMLSpanElement;
const downloadButton = document.getElementById(
  'download-button'
) as HTMLAnchorElement;

// Initialize the Google AI client
let ai: GoogleGenAI;
try {
  ai = new GoogleGenAI({ apiKey: process.env.API_KEY! });
} catch (error) {
  console.error(error);
  showError('Failed to initialize Google AI. Please check your API key.');
  if (synthesizeButton) synthesizeButton.disabled = true;
}

/**
 * Sets the loading state of the UI.
 * @param isLoading - Whether the app is in a loading state.
 */
function setLoading(isLoading: boolean) {
  synthesizeButton.disabled = isLoading;
  spinner.hidden = !isLoading;
  buttonText.textContent = isLoading ? 'Synthesizing...' : 'Synthesize';
}

/**
 * Displays an error message in the UI.
 * @param message - The error message to display.
 */
function showError(message: string) {
  errorMessage.textContent = message;
  errorMessage.hidden = !message;
}

/**
 * Formats time in seconds to a "MM:SS" string.
 * @param seconds - The time in seconds.
 * @returns The formatted time string.
 */
function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);
  return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
}

/**
 * Resets the custom player UI to its initial state.
 */
function resetPlayerUI() {
  playIcon.style.display = 'inline';
  pauseIcon.style.display = 'none';
  seekSlider.value = '0';
  currentTimeDisplay.textContent = '0:00';
  totalDurationDisplay.textContent = '0:00';
}

/**
 * Converts raw PCM audio data into a playable WAV Blob.
 */
function createWavBlob(
  pcmData: Uint8Array,
  sampleRate: number,
  numChannels: number,
  bitsPerSample: number
): Blob {
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const dataSize = pcmData.length;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  function writeString(view: DataView, offset: number, str: string) {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  }

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);
  pcmData.forEach((byte, index) => view.setUint8(44 + index, byte));

  return new Blob([view], { type: 'audio/wav' });
}

/**
 * Main function to handle the synthesis process.
 */
async function handleSynthesize() {
  const textToSynthesize = textInput.value.trim() || textInput.placeholder;
  if (!textToSynthesize) {
    showError('Please enter some text to synthesize.');
    return;
  }

  if (!ai) {
    showError('Google AI Client is not initialized.');
    return;
  }

  setLoading(true);
  showError('');
  audioOutputContainer.hidden = true;
  if (audioPlayer.src) {
    URL.revokeObjectURL(audioPlayer.src);
  }

  try {
    const selectedVoice = voiceSelect.value;
    const response = await ai.models.generateContent({
      // This preview model is from the user's original script.
      model: 'gemini-2.5-flash-preview-tts',
      contents: [{ parts: [{ text: textToSynthesize }] }],
      config: {
        // @ts-ignore
        responseModalities: ['AUDIO'],
        // @ts-ignore
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: selectedVoice },
          },
        },
      },
    });

    // This response structure is based on the user's script.
    // @ts-ignore
    const audioDataB64 =
      response?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

    if (!audioDataB64) {
      throw new Error(
        'No audio data received. The response may have been blocked or the format is unexpected.'
      );
    }

    const audioBytes = Uint8Array.from(atob(audioDataB64), (c) =>
      c.charCodeAt(0)
    );
    const wavBlob = createWavBlob(audioBytes, 24000, 1, 16);
    const audioUrl = URL.createObjectURL(wavBlob);

    audioPlayer.src = audioUrl;
    downloadButton.href = audioUrl;

    resetPlayerUI();
    audioOutputContainer.hidden = false;
  } catch (error) {
    console.error('Error during synthesis:', error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    showError(`An error occurred: ${errorMessage}`);
  } finally {
    setLoading(false);
  }
}

// === Event Listeners ===
synthesizeButton.addEventListener('click', handleSynthesize);

// Custom Player Listeners
playPauseButton.addEventListener('click', () => {
  if (audioPlayer.src) {
    audioPlayer.paused ? audioPlayer.play() : audioPlayer.pause();
  }
});

audioPlayer.addEventListener('play', () => {
  playIcon.style.display = 'none';
  pauseIcon.style.display = 'inline';
});

audioPlayer.addEventListener('pause', () => {
  playIcon.style.display = 'inline';
  pauseIcon.style.display = 'none';
});

audioPlayer.addEventListener('ended', () => {
  playIcon.style.display = 'inline';
  pauseIcon.style.display = 'none';
  audioPlayer.currentTime = 0;
});

audioPlayer.addEventListener('loadedmetadata', () => {
  seekSlider.max = String(audioPlayer.duration);
  totalDurationDisplay.textContent = formatTime(audioPlayer.duration);
});

audioPlayer.addEventListener('timeupdate', () => {
  seekSlider.value = String(audioPlayer.currentTime);
  currentTimeDisplay.textContent = formatTime(audioPlayer.currentTime);
});

seekSlider.addEventListener('input', () => {
  if (audioPlayer.src) {
    audioPlayer.currentTime = seekSlider.valueAsNumber;
  }
});
