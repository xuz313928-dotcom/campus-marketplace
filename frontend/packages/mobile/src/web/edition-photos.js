import {desktopCampaign,stockPostCover,isDisplayOutfit} from './campus-edition.mjs'
import sound from './assets/edition-sound.webp'
import wardrobe from './assets/edition-wardrobe.webp'
import library from './assets/edition-library.webp'
import bookstall from './assets/edition-bookstall.webp'
import bicycle from './assets/campus-bicycle.webp'
import film from './assets/campus-startup-books.mp4?url'
import poster from './assets/campus-books-cover.webp'
import reading from './assets/edition-reading.webp'
import conversation from './assets/edition-conversation.webp'
import outfit from './assets/edition-outfit.webp'
const photos={sound,wardrobe,library,bookstall,bicycle,film,poster,reading,conversation,outfit}
export const displaySampleCover=goods=>isDisplayOutfit(goods)?outfit:''
export const webPostCover=post=>stockPostCover(post,photos)
export const webBanner=row=>desktopCampaign(row,photos)
