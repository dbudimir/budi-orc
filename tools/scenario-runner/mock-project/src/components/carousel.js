// Home page carousel: prev/next arrow buttons move the track by
// one slide. Keyboard navigation is not wired up yet.
export function initCarousel(root) {
  const track = root.querySelector(".carousel-track")
  const slides = track.children.length
  let index = 0
  const show = () => {
    track.style.transform = `translateX(-${index * 100}%)`
  }
  root.querySelector(".carousel-prev").addEventListener("click", () => {
    index = (index - 1 + slides) % slides
    show()
  })
  root.querySelector(".carousel-next").addEventListener("click", () => {
    index = (index + 1) % slides
    show()
  })
  show()
}

initCarousel(document.getElementById("home-carousel"))
