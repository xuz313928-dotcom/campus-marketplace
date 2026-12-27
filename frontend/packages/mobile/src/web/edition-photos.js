import {desktopCampaign} from './campus-edition.mjs'
import sound from './assets/edition-sound.webp'
import wardrobe from './assets/edition-wardrobe.webp'
import library from './assets/edition-library.webp'
import bookstall from './assets/edition-bookstall.webp'
import bicycle from './assets/campus-bicycle.webp'
import film from './assets/campus-startup-books.mp4?url'
import poster from './assets/campus-books-cover.webp'
const photos={sound,wardrobe,library,bookstall,bicycle,film,poster}
export const webBanner=row=>desktopCampaign(row,photos)
