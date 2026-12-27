import {collectionKey} from './campus-edition.mjs'
import books from './assets/edition-handover.webp'
import digital from './assets/collection-digital.webp'
import sports from './assets/collection-sports.webp'
import fashion from './assets/collection-fashion.webp'
import beauty from './assets/collection-beauty.webp'
import living from './assets/collection-living.webp'
import office from './assets/collection-office.webp'
import entertainment from './assets/collection-entertainment.webp'
import ride from './assets/collection-ride.webp'
import misc from './assets/collection-misc.webp'

const photos={books,digital,sports,fashion,beauty,living,office,entertainment,ride,misc}
export const collectionPhoto=category=>photos[collectionKey(category)]||''
