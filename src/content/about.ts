export interface AboutStat {
  label: string;
  value: string;
  raw: string;
}

export interface LakshyaStage {
  number: string;
  title: string;
  description: string;
}

export const ABOUT_TVA = {
  brand: {
    name: 'TRISHA VICTORY ACADEMY',
    tagline: 'Prepare With Purpose',
  },
  aboutUs: {
    heading: 'ABOUT US',
    body: 'Trisha Victory Academy (TVA) is a defence-oriented educational platform established on 8 January 2025. It prepares aspirants for the Services Selection Board (SSB) interview and develops the qualities required of future officers of the Indian Armed Forces. TVA was founded on the belief that quality SSB preparation should be accessible to every deserving aspirant, regardless of financial background. Our approach emphasises practical learning, consistency, personal attention and continuous improvement rather than memorised answers or shortcuts.',
  },
  ourPurpose: {
    heading: 'OUR PURPOSE',
    body: 'Many capable candidates lack proper guidance simply because they cannot afford expensive coaching. TVA was established to bridge this gap by offering structured, affordable and quality SSB preparation. Our aim goes beyond interview preparation: we help aspirants grow into confident, disciplined and responsible individuals.',
  },
  vision: {
    heading: 'VISION',
    body: 'To be a trusted and accessible platform where every aspirant receives the right guidance, equal opportunity and an environment in which to realise their true potential, and to build a community of capable individuals ready to serve the nation with dedication and integrity.',
  },
  mission: {
    heading: 'MISSION',
    items: [
      'Provide structured and comprehensive SSB preparation.',
      'Develop Officer Like Qualities (OLQs) through practical learning.',
      'Strengthen communication skills and self-confidence.',
      'Encourage independent thinking in place of memorised responses.',
      'Offer regular practice, assessment and constructive feedback.',
      'Maintain a supportive environment in which students grow together.',
      'Guide aspirants throughout their preparation journey.',
    ],
  },
  journeyInNumbers: {
    heading: 'OUR JOURNEY IN NUMBERS',
    stats: [
      { value: '90+', label: 'Recommendations', raw: '90+ Recommendations' },
      { value: '550+', label: 'Students Enrolled', raw: '550+ Students Enrolled' },
      { value: 'Lakshya 16', label: 'our current batch', raw: 'Lakshya 16, our current batch' },
      { value: '8 January 2025', label: 'Established', raw: 'Established 8 January 2025' },
    ] satisfies AboutStat[],
  },
  lakshya: {
    heading: 'LAKSHYA: COMPLETE SSB PREPARATION PROGRAMME',
    intro: 'Lakshya is the flagship batch programme of TVA, designed to prepare aspirants for every stage of the SSB process, from fundamentals to advanced practice and assessment.',
    stages: [
      {
        number: '01',
        title: 'Foundation',
        description: 'the five-day SSB procedure, Officer Like Qualities, assessment methods, personality development and self-awareness.',
      },
      {
        number: '02',
        title: 'Screening Tests',
        description: 'OIR, verbal and non-verbal reasoning, PPDT, story writing and narration, and group discussion.',
      },
      {
        number: '03',
        title: 'Psychological Tests',
        description: 'TAT, WAT, SRT and SDT, with regular practice, assessment and detailed feedback.',
      },
      {
        number: '04',
        title: 'Personal Interview',
        description: 'PIQ, self-introduction, family and education, hobbies and interests, current affairs, defence awareness, and mock interviews with personalised feedback.',
      },
      {
        number: '05',
        title: 'GTO Tasks',
        description: 'Group Discussion, GPE, PGT, HGT, Lecturette, Command Task and Individual Obstacles, with emphasis on leadership, teamwork and problem-solving.',
      },
      {
        number: '06',
        title: 'Current Affairs and Communication',
        description: 'daily current affairs, lecturette practice, public speaking and clarity of expression.',
      },
    ] satisfies LakshyaStage[],
  },
  programmeFeatures: {
    heading: 'PROGRAMME FEATURES',
    body: 'Structured preparation across the complete SSB process. Regular psychological test practice with individual feedback. 24x7 doubt-clearing support. Mock interview sessions. Regular discussion and brainstorming activities. Personal attention and continuous guidance.',
    items: [
      'Structured preparation across the complete SSB process.',
      'Regular psychological test practice with individual feedback.',
      '24x7 doubt-clearing support.',
      'Mock interview sessions.',
      'Regular discussion and brainstorming activities.',
      'Personal attention and continuous guidance.',
    ],
  },
  teachingPhilosophy: {
    heading: 'OUR TEACHING PHILOSOPHY',
    body: "We do not create artificial personalities or encourage memorised answers. We improve each student's natural thought process and help them present their genuine personality with confidence.",
  },
  whyTva: {
    heading: 'WHY TVA',
    items: [
      'Affordable, quality preparation',
      'Practical learning through practice, discussion and real-time feedback',
      'Personality development and leadership focus',
      'Continuous support and doubt resolution',
      'Community-based learning',
      'Individual improvement, not comparison',
    ],
  },
  coreValues: {
    heading: 'CORE VALUES',
    items: [
      'Integrity',
      'Discipline',
      'Consistency',
      'Leadership',
      'Teamwork',
      'Self-Improvement',
      'Responsibility',
      'Equal Opportunities',
      'Patriotism',
      'Excellence',
    ],
  },
  batchStudentPortal: {
    heading: 'BATCH STUDENT PORTAL',
    body: 'Exclusive access for enrolled students to class recordings and study material for revision, available at any time.',
  },
  ourMessage: {
    heading: 'OUR MESSAGE',
    body: 'Becoming an officer is not only about clearing an examination or earning a recommendation. It is about developing the right attitude, confidence, responsibility and leadership. TVA is committed to guiding aspirants and supporting them as they move closer to their goal.',
    motto: 'Your Background Does Not Define Your Potential. Your Efforts Do.',
    closing: 'Jai Hind!',
  },
} as const;
