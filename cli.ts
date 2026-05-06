// import Scraper from './legacy-scrapers/mdn/javascript';
// import Scraper from './legacy-scrapers/react';
import Scraper from './legacy-scrapers/babel';
import { fetch } from 'undici';

const scrape = new Scraper();
scrape.run();
