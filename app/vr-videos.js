// VR video websites and a short list of top-quality videos (checked 2026-12-03; the first group 2026-12-26).
// Used by the app's start page; make-bookmarks.js turns the same lists into a Chrome bookmarks file.
// Item: [name, url, note]
var YT_LIST = 'https://www.youtube.com/playlist?list=';
var VR_SITES = [
  {
    group: 'Best places to start: free, no sign-in',
    items: [
      ['DeoVR', 'https://deovr.com/', 'The biggest free VR video library, up to 8K; some are marked Premium'],
      [
        'National Geographic 360°',
        YT_LIST + 'PLivjPDlt6ApRq22sn082ZCC9893XtV8xc',
        'Lions, Victoria Falls, the Okavango',
      ],
      ['AirPano: 8K aerial 360° travel', 'https://www.airpano.com/360video_list.php', 'Flights over famous places'],
      ['BBC Earth: Seven Worlds in 360°', YT_LIST + 'PL50KW6aT4Ugyx3RNd89BI5_YbgH7R0owf', 'Up close with wildlife'],
      ['Red Bull 360°', YT_LIST + 'PLnuf8iyXggLElsb48lL_ml87k_RuK8AB-', 'Waterfalls by kayak, flying over Iguazu'],
      ['Escape VR: 8K VR180 travel', 'https://www.youtube.com/@EscapeVR3D', 'Hikes and cities in sharp 3D'],
      [
        'Hugh Hou: 8K 180°/360° showcases',
        'https://www.youtube.com/@hughhou/featured',
        'Camera tests and demo reels in top quality',
      ],
      ['3D Cinema Online', 'https://www.3dstreaming.org/', 'Free side-by-side 3D videos, for Format → 3D SBS'],
    ],
  },
  {
    group: 'DeoVR, by subject',
    items: [
      ['Top Picks', 'https://deovr.com/categories/top-picks-vr'],
      ['8K videos', 'https://deovr.com/categories/8k-vr'],
      ['Travel & Nature', 'https://deovr.com/categories/travel-nature-vr'],
      ['Travel', 'https://deovr.com/categories/travel-vr'],
      ['Nature', 'https://deovr.com/categories/nature-vr'],
      ['180° videos', 'https://deovr.com/categories/180-vr'],
      ['360° videos', 'https://deovr.com/categories/360-vr'],
      ['Drone', 'https://deovr.com/categories/drone-vr'],
      ['Diving & sea', 'https://deovr.com/categories/diving-vr'],
      ['Space', 'https://deovr.com/categories/space-vr'],
      ['Relaxation', 'https://deovr.com/categories/relaxation-vr'],
    ],
  },
  {
    group: 'More VR video sites',
    items: [
      [
        'GoXR: directory of web VR videos',
        'https://goxr.io/360-vr-videos/',
        'Hand-picked 180°/360° films, channels and platforms',
      ],
      [
        'YouTube VR (official channel)',
        'https://www.youtube.com/channel/UCzuqhhs6NWbgTzMuM09WKDQ',
        "YouTube's own pick of 180°/360° videos",
      ],
      ['afarTV: live VR180 nature', 'https://www.youtube.com/@afartv', 'Volcanoes, auroras, wildlife, some live'],
      [
        'YouTube: search 360° videos',
        'https://www.youtube.com/results?search_query=NASA+360+video&sp=EgJ4AQ%253D%253D',
        "YouTube's own 360° filter; change the search words",
      ],
      ['AirPano 8K playlist', 'https://www.youtube.com/playlist?list=PLBIsvuObDf1ufPoqqGpmOyytdPHRUTvHf'],
    ],
  },
  {
    group: "360° photos, tours & VR experiences (use the site's own VR / goggles button)",
    items: [
      [
        'Explore POV: VR180 travel films',
        'https://explorepov.com/vr',
        'Press Enter VR. Its first film is free; more need its account',
      ],
      ['360Cities', 'https://www.360cities.net/', '360° panoramas and videos from around the world'],
      ['Kuula: explore tours & panoramas', 'https://kuula.co/explore', 'Featured 360° photos and walk-through tours'],
      ['AirPano: 360° aerial photos', 'https://www.airpano.com/360photo_list.php', 'Famous places from the sky'],
      ['Matterport Discover', 'https://discover.matterport.com/', '3D walk-through tours of homes, museums, landmarks'],
      [
        'The National Gallery, London',
        'https://www.nationalgallery.org.uk/visiting/virtual-gallery',
        'Walk the galleries',
      ],
      ['Resortlife VR: Maldives resorts', 'https://resortlife.travel/vr', '360° tours of 46 resorts'],
      [
        'Access Mars (Google + NASA)',
        'https://experiments.withgoogle.com/access-mars',
        'Real Mars surface from Curiosity',
      ],
      ['Artemis: Moon flyby', 'https://wulfdesign.github.io/lunar-flyby-xr/', 'Real-physics trip around the Moon'],
      ['Sketchfab: 3D models', 'https://sketchfab.com/', 'Millions of 3D models, many viewable in VR'],
      ['GoXR: Education & Art', 'https://goxr.io/education-art/', 'Virtual museums and art in VR'],
      ['GoXR: Games', 'https://goxr.io/games/', 'Free games that run in the browser in VR'],
    ],
  },
  {
    group: '3D movies & trailers (like Avatar in the cinema): pick Format → 3D SBS',
    items: [
      [
        '3DMTrailers',
        'https://www.youtube.com/channel/UCmox2bgR173KUmeh_iYjTRg/videos',
        'Hollywood movie trailers in side-by-side 3D',
      ],
      [
        'Only real 3D trailers',
        'https://www.youtube.com/channel/UCEAONUVddZaa6sxa28eflOg/videos',
        'Trailers from films shot or converted for 3D',
      ],
      [
        'YouTube: search 3D videos',
        'https://www.youtube.com/results?search_query=3D+SBS+movie+trailer&sp=EgIwAQ%253D%253D',
        "YouTube's own 3D filter; change the search words",
      ],
    ],
  },
];

var VR_TOP = [
  {
    group: '180° 3D (VR180): sharpest, best depth',
    items: [
      ['Iceland & Beyond: VR180 Showreel', 'https://www.youtube.com/watch?v=4SuahQ5YRhg'],
      ['Swiss Alps Hike: North Face Trail', 'https://www.youtube.com/watch?v=0sv9x0DaWvs'],
      ['Skywalk: Swiss Mountain Bridge', 'https://www.youtube.com/watch?v=pJpqkBN2oBQ'],
      ['French Alps: Winter Forest Hike', 'https://www.youtube.com/watch?v=-jsdh-eQqt8'],
      ['Thailand: Elephants & Temples', 'https://www.youtube.com/watch?v=wZlnkz56Eh4'],
      ['Santiaguito Volcano: Full Day', 'https://www.youtube.com/watch?v=nNAGhYcASI8'],
      ['Zen Escape: Mountain & River Timelapse', 'https://www.youtube.com/watch?v=A3msIPJO2bs'],
      ['Sunset Waves', 'https://www.youtube.com/watch?v=FrRy6Wfyfg0'],
      ['San Francisco: North Beach', 'https://www.youtube.com/watch?v=NaJSlu26l_E'],
      ['Kasai Aquarium, Tokyo', 'https://www.youtube.com/watch?v=soGOKH9c2As'],
    ],
  },
  {
    group: '360° 3D: look all around, with depth',
    items: [
      ['A Relaxing Day at the Beach', 'https://www.youtube.com/watch?v=ioVU8ZIrVl4'],
      ['VR Dance Experience (60 fps)', 'https://www.youtube.com/watch?v=BrW7Xi6iooI'],
      ['Galactic Quicksand Nebula', 'https://www.youtube.com/watch?v=YxI2CiQ8ItA'],
      ['8K Stereo 3D Samples', 'https://www.youtube.com/watch?v=vru6oqCNXPI'],
    ],
  },
  {
    group: '360° 2D: look all around',
    items: [
      ['AirPano: Caribbean, aerial & underwater', 'https://www.youtube.com/watch?v=CIn-TjElcGw'],
      ['Kamikochi, Japan', 'https://www.youtube.com/watch?v=iGv_uHLUSU4'],
      ['Dancing Auroras, Iceland', 'https://www.youtube.com/watch?v=VrMu1qPs1n4'],
      ['Fly Through Madeira', 'https://www.youtube.com/watch?v=cqKpftypHoQ'],
    ],
  },
];
if (typeof module !== 'undefined') module.exports = { VR_SITES, VR_TOP };
