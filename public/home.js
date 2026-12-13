// Shared content + building blocks for the three homepage options.
// Each page drops <div data-render="posts|cities|tools|gram|socials"></div> where it wants a block,
// and styles the output its own way.
{
  const IMG = 'https://cdn.prod.website-files.com/63fb5cfe76d6a30b7e69cbb4/';
  const IG = 'https://cdn.prod.website-files.com/63fb5cfe76d6a37de069cb9f/';

  const H = window.HOME = {
    IMG, IG,
    avatar: IG + '6632a449bb773ef5b344a4de_Instagram%201.jpg',
    latest: {
      kind: 'Hotel review', place: 'Minato City, Tokyo', country: 'Japan',
      title: 'Shiba Park Hotel Tokyo Review: A Library-Themed Designer Hotel',
      short: 'Sleeping in a library in Tokyo',
      excerpt: 'My honest review of Shiba Park Hotel, a concept library hotel in quiet Minato City, Tokyo. Thousands of books, inspiring design, and a calm rest.',
      img: IMG + '6b1c5623e273404e2562864a_6b1c53ea86219b78ffc4db0e_Shiba%2520Park%2520Hotel%2520Atrium.jpeg'
    },
    posts: [
      { t: 'Best Countries For Taurus Travel: Eat, Sleep, Luxury, Repeat', k: 'Inspiration', p: 'Worldwide', e: 'Slow food. Sensory overload. Landscapes that make you feel something. Here\'s exactly where a Taurus should travel.', img: '6a7b96f8708bdc2518e8b5ea_Ponte%20Luis%20I%20Bridge%2C%20Porto%20Ribiera%2C%20Portugal.jpg' },
      { t: 'The Best Lima Food Guide: Local Dishes, Delicacies, Cuisines & Restaurants', k: 'Food guide', p: 'Lima, Peru', e: 'Chifa, Nikkei and Incan cuisines, from street eats to high-end restaurants like Maido and Central.', img: '6a56c94888db3381edce6f70_lima-arroz-tapado.webp', href: 'post.html' },
      { t: 'EPIC Museum Dublin Review: The Most Immersive Museum In Europe', k: 'Review', p: 'Dublin, Ireland', e: 'Unlike any museum you\'ve ever visited. My honest review, what to expect, and how to book.', img: '6a4d4a6421284aa34aed22bd_epic-museum-dublin-francis-bacon-irish-artists-gallery.jpeg' },
      { t: 'Phenomenal Phu Quoc Travel Guide: Things To Do, Where To Stay & Itineraries', k: 'Travel guide', p: 'Phu Quoc, Vietnam', e: '3, 5 and 7 day itineraries, plus the honest tips you\'ll wish you\'d known sooner.', img: '69f7f80c93056b58563b3eeb_Phu%20Quoc%20Cover.jpg' },
      { t: 'Travelling in Albania: Exploring 7 Cities & Their Unique Vibes', k: 'Travel guide', p: 'Albania', e: 'Saranda\'s coastal charm, Tirana\'s urban buzz, and more hidden gems.', img: '64dfed9043a19b1d32f48d5c_Ksamil%2C%20Albania%20cover.jpg' },
      { t: '16 Unmissable Things To Do In Tbilisi, Georgia', k: 'Travel guide', p: 'Tbilisi, Georgia', e: 'Wines, day trips and explorations in Georgia\'s capital.', img: '65af0cfa63e743038d7a89f9_Mother%20Of%20Georgia%20Cover.jpg' },
      { t: '12 Lessons, 12 Countries, 12 Months: My Third Trip Around The World', k: 'Essay', p: 'Around the world', e: 'Lessons from a solo nomad\'s third lap: Peru, Portugal, Spain, Indonesia and more.', img: '68d8f22f92c75a0a4ae7ca1d_Monsters.jpg' }
    ],
    vietnam: {
      blurb: 'Vietnam is a stunning nation with scenic nature, amazing food, a rich culture, and hospitable people. I spent about a month in Vietnam exploring the country as a solo traveling digital nomad and loved every moment of it.',
      hero: IG + '6632a449583a2c49fbc1229b_Instagram%204.jpg',
      guides: [
        { city: 'Hoi An', region: 'Central Vietnam', t: 'The Hoi An Travel Guide For Solo Travellers, Backpackers, And Digital Nomads', img: IMG + '64bad17495f68d205551a3ed_Hoi%20An%20for%20Solo%20Travellers%20and%20Digital%20Nomads.jpg' },
        { city: 'Hanoi', region: 'Northern Vietnam', t: 'The Ultimate Hanoi Solo Travel Guide: Day Trips, Things To Do, Where To Stay', img: IMG + '6470ab1929b92d48d45dc406_Train%20Street%20in%20Hanoi.jpg' },
        { city: 'Ho Chi Minh City', region: 'Southern Vietnam', t: 'The Ultimate Ho Chi Minh City Travel Guide: 13 Must-See Attractions & Things To Do', img: IMG + '64510ebe248d634463a05acc_City%20Hall%20in%20Ho%20Chi%20Minh%20City.jpeg' }
      ]
    },
    cities: [
      { h: 'Popular solo travel cities', note: 'Flying somewhere solo? These cities are some of the best solo travel spots.', list: [
        ['Lisbon', 'Portugal', '640cf28eaa58d3758b4e8baa_Alfama%20in%20Lisbon.jpg'],
        ['Dublin', 'Ireland', '64296f5df9d51a9ee596119f_Temple%20Bar%20in%20Dublin%20Ireland.jpg'],
        ['Hanoi', 'Vietnam', '6470ab1929b92d48d45dc406_Train%20Street%20in%20Hanoi.jpg'],
        ['Porto', 'Portugal', '64ea7b8c3feded5cf7bf18f7_Luis%20Ponte%20I%20Bridge%2C%20Porto%20Ribiera%2C%20Portugal.jpg']] },
      { h: 'My digital nomad picks', note: 'In search of an inspiring, culturally-rich city to work remotely from?', list: [
        ['Malaga', 'Spain', '64640420ec7378b8a1a909d8_City.jpg'],
        ['Medellín', 'Colombia', '6722b06b16a3e226c4a2e33b_65f774c138c4b8a09b6b50ef_Medellin%2520Cover.jpeg'],
        ['Tbilisi', 'Georgia', '65af0cfa63e743038d7a89f9_Mother%20Of%20Georgia%20Cover.jpg'],
        ['Lisbon', 'Portugal', '640cf28eaa58d3758b4e8baa_Alfama%20in%20Lisbon.jpg']] },
      { h: 'Hidden gems to discover', note: 'Places you may not have had on your radar that were a treat to visit.', list: [
        ['Essaouira', 'Morocco', '641e30dd915522f5337455b3_Essaouira%20Harbour.jpg'],
        ['Saranda', 'Albania', '64dfed9043a19b1d32f48d5c_Ksamil%2C%20Albania%20cover.jpg'],
        ['Belfast', 'United Kingdom', '6535f455d7d446708a76fcfb_Titanic%20Building%20in%20Belfast%2C%20Northern%20Ireland%202.jpg'],
        ['Almaty', 'Kazakhstan', '6510c49f3755a26882e87b6f_Big%20Almaty%20Lake%20in%20Almaty%2C%20Kazakhstan.jpg']] }
    ],
    hack: {
      t: 'Get a discount on your next Airbnb booking with this message template',
      e: 'Are you looking to save money on your next Airbnb booking? Here\'s a travel hack that will help you save hundreds of dollars over time.',
      img: IMG + '645ab783463c77d4ca9c421d_Airbnb%20Travel%20Hack%20Cover.jpg'
    },
    gram: [
      ['6632a449bb773ef5b344a4de_Instagram%201.jpg', 'Shkoder, Albania'],
      ['6632a4493adb6897d5225c9e_Instagram%206.jpg', 'Sunset boat, Budva'],
      ['6632a449799d61621affb348_Instagram%203.jpg', 'Atop Hang Mua, Ninh Binh'],
      ['6632a44af6dc920c60f4e6ab_Instagram%207.jpg', 'Eating through Mexico'],
      ['6632a449f6dc920c60f4e617_Instagram%202.jpg', 'Beach day, Tulum'],
      ['6632a449b0c2b74bb56a4e75_Instagram%205.jpg', 'Chronicle of Georgia, Tbilisi'],
      ['6632a449583a2c49fbc1229b_Instagram%204.jpg', 'Coconut boat, Hoi An'],
      ['6632a44a799d61621affb3d5_Instagram%208.jpg', 'Lantern night, Hoi An']
    ],
    socials: [
      ['Instagram', 'https://www.instagram.com/nivtravels'],
      ['X', 'https://www.x.com/travelwithniv'],
      ['Threads', 'https://www.threads.net/@nivtravels'],
      ['Pinterest', 'https://www.pinterest.com/travelwithniv']
    ],
    toolsNote: 'Just so you know, if you grab something through these links, I\'ll get a lil referral fee to keep my blog running – but don\'t worry, it won\'t cost you extra. It\'s a win-win situation.',
    tools: [
      { n: 'Skyscanner', k: 'Flights', d: 'Discover the best flight deals, your go-to for affordable airfares.', c: 'Find cheap flights', u: 'http://skyscanner.pxf.io/niv' },
      { n: 'Expedia', k: 'Stays', d: 'A wide range of hotels and apartments for your perfect stay.', c: 'Book your next stay', u: 'https://expedia.com/affiliate/8olnXhV' },
      { n: 'GetYourGuide', k: 'Experiences', d: 'Unique experiences and a variety of exciting travel activities.', c: 'Book experiences', u: 'https://www.getyourguide.com/?partner_id=S2DTQS4&utm_medium=online_publisher&cmp=BlogPostEnd' },
      { n: 'Viator', k: 'Tours', d: 'Things to do, sightseeing tours, day trips and more.', c: 'Book tours', u: 'https://www.viator.com/?pid=P00117825&mcid=42383&medium=link&campaign=BlogPostEnd' },
      { n: 'Hostelworld', k: 'Hostels', d: 'For the budget-savvy traveller: the best hostels worldwide.', c: 'Explore hostels', u: '#' },
      { n: 'Airalo', k: 'eSIM', d: 'Stay connected without the hassle. Grab an eSIM in a few taps.', c: 'Get an eSIM', u: 'https://airalo.pxf.io/niv' },
      { n: 'Wise', k: 'Money', d: 'A multi-currency card for seamless spending on the go.', c: 'Get a Wise card', u: 'https://wise.prf.hn/l/aQw3W3A' },
      { n: 'Genki', k: 'Insurance', d: 'International travel insurance for a worry-free adventure.', c: 'Get insured', u: 'http://www.genki.world/with/niv' }
    ]
  };

  const pad = i => String(i + 1).padStart(2, '0');
  const R = {
    posts: () => `<div class="posts">${H.posts.map((p, i) => `
      <a class="post${i === 0 ? ' post--lead' : ''}" href="${p.href || '#'}">
        <div class="post__img"><img src="${IMG + p.img}" alt="" loading="lazy"></div>
        <div class="post__body">
          <div class="post__meta"><span>${p.k}</span><span>${p.p}</span></div>
          <h3>${p.t}</h3>
          <p>${p.e}</p>
        </div>
        <span class="post__n">${pad(i + 1)}</span>
      </a>`).join('')}</div>`,

    cities: () => `<div class="cities">${H.cities.map(g => `
      <div class="ccol">
        <h3>${g.h}</h3>
        <p>${g.note}</p>
        <ul>${g.list.map(([c, k, img]) => `
          <li><a class="crow" href="#" data-img="${IMG + img}">
            <img class="crow__dot" src="${IMG + img}" alt="" loading="lazy">
            <span class="crow__name">${c}</span>
            <span class="crow__cty">${k}</span>
            <span class="crow__arr">↗</span>
          </a></li>`).join('')}</ul>
      </div>`).join('')}</div>
      <div class="peek" aria-hidden="true"><img alt=""></div>`,

    tools: () => `<div class="tools">${H.tools.map((t, i) => `
      <a class="tool" href="${t.u}" target="_blank" rel="sponsored noopener">
        <span class="tool__k">${t.k}</span>
        <h3>${t.n}</h3>
        <p>${t.d}</p>
        <span class="tool__c">${t.c} <i>↗</i></span>
      </a>`).join('')}</div>`,

    gram: () => `<div class="grams">${H.gram.map(([img, cap]) => `
      <a class="g" href="https://www.instagram.com/nivtravels" target="_blank" rel="noopener">
        <img src="${IG + img}" alt="${cap}" loading="lazy"><span class="g__cap">${cap}</span>
      </a>`).join('')}</div>`,

    socials: () => `<ul class="socials">${H.socials.map(([n, u]) => `<li><a href="${u}" target="_blank" rel="noopener">${n} <i>↗</i></a></li>`).join('')}</ul>`
  };

  document.querySelectorAll('[data-render]').forEach(el => { el.outerHTML = R[el.dataset.render](); });

  // City hover preview follows the cursor.
  const peek = document.querySelector('.peek');
  if (peek && matchMedia('(hover: hover)').matches) {
    const pimg = peek.querySelector('img');
    document.querySelectorAll('.crow').forEach(a => {
      a.addEventListener('mouseenter', () => { pimg.src = a.dataset.img; peek.classList.add('on'); });
      a.addEventListener('mouseleave', () => peek.classList.remove('on'));
      a.addEventListener('mousemove', e => {
        const x = e.clientX + 180 > innerWidth - 120 ? e.clientX - 180 : e.clientX + 180;
        peek.style.left = x + 'px'; peek.style.top = e.clientY + 'px';
      });
    });
  }
}
