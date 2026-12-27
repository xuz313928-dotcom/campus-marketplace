# 云端文档解析依赖

- unpdf 2.1.0：MIT，https://github.com/unjs/unpdf ，用于服务端 PDF 文本提取。
- Mozilla PDF.js 6.4.299：Apache-2.0，由 unpdf 的 serverless 构建分发；https://github.com/mozilla/pdf.js 。未修改其库代码。
- fflate 0.8.3：MIT，https://github.com/101arrowz/fflate ，用于 DOCX ZIP 解压。

许可文本保留在 LICENSES/ 目录。隔离森林及验证逻辑复用本项目已有 Java 实现并适配为云端 JavaScript；没有引入外部不明算法代码。


## Department-store redesign reference and media

- Layout and merchandising reference: https://www.selfridges.com/US/en/ . Only its information organization and interaction patterns were studied; no brand logos, campaign images, videos or product claims were copied.
- Homepage desk video and its poster: Vlada Karpovich, Pexels video 4058002, https://www.pexels.com/video/a-woman-drinking-coffee-while-typing-on-her-laptop-4058002/ . Pexels License: https://www.pexels.com/license/ . Used as promotional stock footage, not as a seller's product video or a claim of endorsement.
- The existing campus objects composition is a project promotional asset. Neither promotional asset creates product stock, reviews or transaction counts.

## Web campaign film — Pass It On

The desktop site pairs its stock HOME banner with a ten-second campus book exchange film and a poster from the first frame. It keeps the original mobile campaign separate. The source footage was trimmed, graded and edited for this promotion under the [Pexels License](https://www.pexels.com/license/). The students are illustrative and do not represent specific sellers or transactions.

- [Campus steps — George Pak](https://www.pexels.com/video/man-and-woman-walking-together-going-inside-the-campus-7969486/)
- [Choosing a book — Yan Krukau](https://www.pexels.com/video/friends-looking-at-a-book-8199435/)
- [Pages in sunlight — Dario Fernandez Ruz](https://www.pexels.com/video/a-woman-reading-a-book-7809660/)
- [Reading together — Yan Krukau](https://www.pexels.com/video/people-reading-books-8199325/)

The new film uses an original ten-second instrumental generated with Sound. All source audio was removed.

## Opening film and photographic refresh

- An archived, inactive CMS reference embeds the original YouTube player returned by the official Selfridges channel's oEmbed endpoint: https://www.youtube.com/watch?v=Qy2WbushpeE (Selfridges and Disney: A Most Magical Christmas). It is attributed as a reference film, retains the official player's controls/branding, and is not downloaded, rehosted, or represented as a Campus Market production or endorsement. Player integration follows https://developers.google.com/youtube/player_parameters and the IFrame API.
- Original mobile campaign footage and its poster: Mikhail Nilov, Pexels 6835637, https://www.pexels.com/video/woman-modeling-with-neon-lights-6835637/ . Original 1920x1080 H.264 MP4, 20.72 seconds, silent.
- Headphones photograph: Pavel Danilyuk, Pexels 8038332, https://www.pexels.com/photo/cordless-headphones-on-pink-background-8038332/ .
- Fashion photograph: Jace Oner, Pexels 12817683, https://www.pexels.com/photo/young-woman-in-colorful-clothing-12817683/ .
- The Pexels materials use https://www.pexels.com/license/ for website promotion. They do not create actual listings, inventory, sales, reviews, or claims of endorsement. The old project-created promotional composition remains in source history but is no longer selected for these homepage features.

## Long storefront promotional sections

- Bicycle photograph: Pexels photo 276517, https://www.pexels.com/photo/276517/ ; image source https://images.pexels.com/photos/276517/pexels-photo-276517.jpeg . Used for the cycling category editorial, not an actual seller listing.
- Campus students photograph: RDNE Stock Project, Pexels 7683887, https://www.pexels.com/photo/a-group-of-college-students-walking-at-the-campus-7683887/ . Used for the campus-community promotional section; depicted people are not platform accounts or endorsements.
- Both images use the Pexels License, https://www.pexels.com/license/ . The independent carousel reuses the previously attributed headphones, fashion and desk photos. All published media is stored through the existing CMS upload API; no external image hotlink is required for these sections.

## Opening background music

- Music: **Deep Urban**, by **Eugenio Mininni**, Mixkit track 623. Official track catalogue: https://mixkit.co/free-stock-music/tech-house/ ; original audio https://assets.mixkit.co/music/623/623.mp3 .
- License: **Mixkit Stock Music Free License**, https://mixkit.co/license/#musicFree ; full text https://mixkit.co/license/modal/musicFree/ . The license permits commercial and non-commercial online video/marketing use. The music is not offered as a standalone download, claimed as original, or registered in a rights-management service.
- Integration: an excerpt from 35.00–55.72 seconds accompanies the existing 20.72-second Pexels opening footage. Volume normalization and short fades were applied for background use. The original video frames are preserved; the new MP4 adds an AAC audio track and fast-start metadata. The original silent file remains available internally.
