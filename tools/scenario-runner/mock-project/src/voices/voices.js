// Voice announcements: the storefront reads order updates aloud
// in the warehouse app. Today a single voice is configured.
export const VOICES = [
  { id: "aria-us", label: "Aria (US)", lang: "en-US" },
]

export function currentVoice() {
  return VOICES[0]
}

export function speak(text) {
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.voice = speechSynthesis.getVoices().find((v) => v.lang === currentVoice().lang)
  speechSynthesis.speak(utterance)
}
