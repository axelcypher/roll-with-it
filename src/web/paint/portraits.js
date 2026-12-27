const BILDCHEN = (() => {
  const K = (a, b, t) =>
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><defs><linearGradient id="g" x2=".4" y2="1"><stop stop-color="' +
        a +
        '"/><stop offset="1" stop-color="' +
        b +
        '"/></linearGradient><linearGradient id="h" x2="1"><stop stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#12081c" stop-opacity=".4"/></linearGradient></defs><rect width="80" height="80" fill="url(#g)"/>' +
        t +
        '</svg>',
    );
  const auge = (x, y, c) =>
    '<circle cx="' +
    (x - 7) +
    '" cy="' +
    y +
    '" r="2" fill="' +
    (c || '#2a1826') +
    '"/><circle cx="' +
    (x + 7) +
    '" cy="' +
    y +
    '" r="2" fill="' +
    (c || '#2a1826') +
    '"/>';
  return {
    dwarf: K(
      '#e08a54',
      '#7a2a3c',
      '<path d="M8 84Q10 58 40 58T72 84Z" fill="#4c4a63"/><path d="M22 40Q14 60 18 74L27 70Q24 54 28 42ZM58 40Q66 60 62 74L53 70Q56 54 52 42Z" fill="#c2502a"/><path d="M24 36Q24 62 40 62T56 36Q54 22 40 22T24 36Z" fill="#f0bd97"/><path d="M20 38Q18 14 40 13T60 38Q50 31 40 31T20 38Z" fill="#8f97ad"/><path d="M37 12H43V42H37Z" fill="#b9c0d2"/><path d="M20 30Q8 26 9 12Q16 20 23 21ZM60 30Q72 26 71 12Q64 20 57 21Z" fill="#f3e3c4"/><path d="M34 54Q40 58 46 54" stroke="#8c3f34" stroke-width="2" fill="none" stroke-linecap="round"/>' +
        auge(40, 43) +
        '<rect width="80" height="80" fill="url(#h)"/>',
    ),
    halfling: K(
      '#6fae74',
      '#1f4a4c',
      '<path d="M8 84Q12 58 40 58T72 84Z" fill="#23434a"/><path d="M14 66Q10 18 40 12Q70 18 66 66Q54 72 40 72T14 66Z" fill="#2f6a5a"/><path d="M24 42Q24 63 40 63T56 42Q55 26 40 26T24 42Z" fill="#eebc90"/><path d="M24 40Q26 24 41 24Q56 26 56 40Q50 30 44 36Q38 28 32 36Q28 34 24 40Z" fill="#6b3b22"/><path d="M33 54Q41 60 48 52" stroke="#8c4a34" stroke-width="2" fill="none" stroke-linecap="round"/>' +
        auge(40, 45) +
        '<rect width="80" height="80" fill="url(#h)"/>',
    ),
    cleric: K(
      '#f1cb6a',
      '#9a5a3a',
      '<circle cx="40" cy="36" r="29" fill="none" stroke="#fff1c4" stroke-width="2.5"/><path d="M40 3V11M17 13L22 19M63 13L58 19M7 36H14M73 36H66" stroke="#fff1c4" stroke-width="2.5" stroke-linecap="round"/><path d="M8 84Q12 60 40 60T72 84Z" fill="#f4efe4"/><path d="M20 62Q14 20 40 18T60 62Q50 68 40 68T20 62Z" fill="#3b2530"/><path d="M26 40Q26 62 40 62T54 40Q53 27 40 27T26 40Z" fill="#c98d68"/><path d="M26 41Q26 25 40 25T54 41Q48 33 40 32Q32 33 26 41Z" fill="#3b2530"/><path d="M34 54Q40 58 46 54" stroke="#6e3428" stroke-width="2" fill="none" stroke-linecap="round"/>' +
        auge(40, 45) +
        '<rect width="80" height="80" fill="url(#h)"/>',
    ),
    elf: K(
      '#7f8ff0',
      '#33246e',
      '<path d="M8 84Q12 60 40 60T72 84Z" fill="#241a52"/><path d="M27 42Q12 34 6 24Q10 46 27 52ZM53 42Q68 34 74 24Q70 46 53 52Z" fill="#e9c8b0"/><path d="M22 66Q18 24 40 20T58 66L52 58H28Z" fill="#dfe3f5"/><path d="M27 40Q27 63 40 63T53 40Q52 26 40 26T27 40Z" fill="#f3d6c0"/><path d="M27 42Q28 25 43 24Q53 27 53 42Q48 32 40 31Q31 33 27 42Z" fill="#eef0fb"/><path d="M40 27L43 31L40 35L37 31Z" fill="#6fd8ff"/><path d="M35 55H45" stroke="#8c4a44" stroke-width="2" stroke-linecap="round"/>' +
        auge(40, 45) +
        '<rect width="80" height="80" fill="url(#h)"/>',
    ),
    orc: K(
      '#c9654a',
      '#3a2140',
      '<path d="M8 84Q10 58 40 58T72 84Z" fill="#5a3426"/><path d="M10 66L18 56L24 66L32 57L40 67L48 57L56 66L62 56L70 66V84H10Z" fill="#8a6448"/><path d="M24 34L10 28Q13 42 24 46ZM56 34L70 28Q67 42 56 46Z" fill="#6f9a6a"/><path d="M22 36Q20 64 40 64T58 36Q56 18 40 18T22 36Z" fill="#86b27c"/><path d="M22 36Q20 12 40 12T58 36Q50 25 40 25T22 36Z" fill="#2a1a2c"/><path d="M36 12Q38 2 46 2Q48 10 44 14Z" fill="#2a1a2c"/><path d="M28 39L36 41M52 39L44 41" stroke="#3f5f3c" stroke-width="2.6" stroke-linecap="round"/><path d="M31 55H49" stroke="#3f5f3c" stroke-width="2.2" stroke-linecap="round"/><path d="M31 56L33 48L36 56ZM44 56L47 48L49 56Z" fill="#fff6e0"/>' +
        auge(40, 45) +
        '<rect width="80" height="80" fill="url(#h)"/>',
    ),
    goblin: K(
      '#54633a',
      '#1c2320',
      '<path d="M12 84Q14 62 40 62T68 84Z" fill="#3a2a22"/><path d="M26 40Q10 34 1 18Q22 20 32 30ZM54 40Q70 34 79 18Q58 20 48 30Z" fill="#7fa04a"/><path d="M22 40Q22 66 40 66T58 40Q56 22 40 22T22 40Z" fill="#94b858"/><path d="M27 37L37 42M53 37L43 42" stroke="#33421c" stroke-width="3" stroke-linecap="round"/><path d="M38 45L35 53H44Z" fill="#6f8f3c"/><path d="M30 57Q40 62 50 57" stroke="#33421c" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M33 58L35 53L37 59Z" fill="#fff6d8"/>' +
        auge(40, 45, '#ffdf6a') +
        '<rect width="80" height="80" fill="url(#h)"/>',
    ),
    ice: K(
      '#8fd6f2',
      '#12395e',
      '<path d="M6 84Q12 56 40 56T74 84Z" fill="#1d5a84"/><path d="M20 40L15 14L26 24L31 6L39 21L48 4L53 23L65 13L60 40Z" fill="#dff7ff"/><path d="M22 40Q22 60 40 60T58 40Q56 25 40 25T22 40Z" fill="#0c2947"/><path d="M26 48Q40 54 54 48L50 68L45 60L40 78L35 61L30 69Z" fill="#e9faff"/><path d="M28 38L36 41M52 38L44 41" stroke="#bff0ff" stroke-width="3" stroke-linecap="round"/><rect width="80" height="80" fill="url(#h)"/>',
    ),
  };
})();
export { BILDCHEN as PORTRAITS };
