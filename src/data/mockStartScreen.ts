export interface MockResultItem {
  id: string;
  name: string;
  entry: string;
  board: string;
  initials: string;
}

export interface MockFeedbackItem {
  id: string;
  name: string;
  batch: string;
  quote: string;
  rating: number;
  initials: string;
}

export const MOCK_RESULTS: MockResultItem[] = [
  {
    id: 'res-1',
    name: 'Aarav Sharma',
    entry: 'NDA-154 Recommended',
    board: '18 SSB Allahabad',
    initials: 'AS',
  },
  {
    id: 'res-2',
    name: 'Ananya Verma',
    entry: 'CDS (OTA) Recommended',
    board: '31 SSB Kapurthala',
    initials: 'AV',
  },
  {
    id: 'res-3',
    name: 'Rohan Kulkarni',
    entry: 'AFCAT Flying Branch',
    board: '2 AFSB Mysuru',
    initials: 'RK',
  },
];

export const MOCK_FEEDBACK: MockFeedbackItem[] = [
  {
    id: 'fb-1',
    name: 'Vikramaditya Nair',
    batch: 'Lakshya 14',
    quote: 'Daily WAT & SRT feedback helped me stay natural instead of reciting coached lines.',
    rating: 5,
    initials: 'VN',
  },
  {
    id: 'fb-2',
    name: 'Meera Deshmukh',
    batch: 'Lakshya 15',
    quote: 'Mock interviews and GPE discussions built real clarity before my Bangalore board.',
    rating: 5,
    initials: 'MD',
  },
  {
    id: 'fb-3',
    name: 'Siddharth Rawat',
    batch: 'Lakshya 13',
    quote: 'Structured revision with batch recordings made all the difference during college exams.',
    rating: 5,
    initials: 'SR',
  },
];
