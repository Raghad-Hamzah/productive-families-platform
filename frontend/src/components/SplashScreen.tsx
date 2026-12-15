import { NatajBrandMark } from './AppIcons';

export function SplashScreen() {
  return (
    <main className="nataj-splash-screen" aria-label="شاشة تحميل تطبيق نتاج">
      <svg
        className="nataj-splash-bg-svg"
        viewBox="0 0 1536 884"
        fill="none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id="waveLeftSage"
            x1="0"
            y1="700"
            x2="1536"
            y2="884"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#8FA281" stopOpacity="0.72" />
            <stop offset="45%" stopColor="#B9C6AD" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#DCE3D2" stopOpacity="0.45" />
          </linearGradient>
          <linearGradient
            id="waveMidSage"
            x1="0"
            y1="680"
            x2="1536"
            y2="884"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#9EB091" stopOpacity="0.55" />
            <stop offset="60%" stopColor="#CFD8C4" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#E6EADB" stopOpacity="0.35" />
          </linearGradient>
          <linearGradient id="leafGradA" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#C8D2BC" />
            <stop offset="100%" stopColor="#99AA8C" />
          </linearGradient>
          <linearGradient id="leafGradB" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#DCE3D2" />
            <stop offset="100%" stopColor="#B4C2A6" />
          </linearGradient>
        </defs>

        <path
          d="M0 0H700C610 150 420 225 220 215C105 210 35 190 0 165V0Z"
          fill="#F2EADF"
          fillOpacity="0.65"
        />
        <path
          d="M0 545C175 565 290 665 445 735C630 818 820 830 1050 800C1250 774 1400 765 1536 790V884H0V545Z"
          fill="#EFE8DA"
          fillOpacity="0.55"
        />
        <path
          d="M0 680C210 660 390 715 585 775C815 845 1030 825 1235 775C1360 745 1455 748 1536 770V884H0V680Z"
          fill="url(#waveMidSage)"
        />
        <path
          d="M0 735C180 712 365 752 570 818C775 884 995 865 1210 815C1350 782 1455 785 1536 805V884H0V735Z"
          fill="url(#waveLeftSage)"
        />
        <path
          d="M0 778C145 760 285 788 430 842C525 878 630 884 740 884H0V778Z"
          fill="#829674"
          fillOpacity="0.55"
        />
        <path
          d="M1540 792C1390 760 1245 712 1090 730C960 745 835 815 695 832C530 852 380 805 210 775C120 758 55 765 0 780"
          stroke="#99AA8C"
          strokeWidth="1.5"
          strokeOpacity="0.65"
          fill="none"
        />

        {/* Top-left olive branch */}
        <g>
          <path
            d="M-15 205C75 142 185 95 335 78C385 72 425 78 460 95"
            stroke="#8FA182"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M275 88C305 104 328 122 346 144"
            stroke="#99AA8C"
            strokeWidth="1.3"
            strokeLinecap="round"
          />
          <path
            d="M312 110C328 112 342 118 354 128"
            stroke="#99AA8C"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <circle cx="322" cy="142" r="7.5" fill="#E9DEC8" stroke="#D3C4A8" strokeWidth="1" />
          <circle cx="356" cy="148" r="8" fill="#E9DEC8" stroke="#D3C4A8" strokeWidth="1" />
          <circle cx="358" cy="126" r="6.5" fill="#EDE4D2" stroke="#D3C4A8" strokeWidth="1" />

          <path d="M18 228C48 240 84 268 104 314C62 308 28 280 18 228Z" fill="url(#leafGradB)" fillOpacity="0.65" />
          <path d="M48 168C96 174 146 206 178 258C124 252 76 220 48 168Z" fill="url(#leafGradA)" fillOpacity="0.82" />
          <path d="M4 145C20 100 54 68 98 54C88 98 54 132 4 145Z" fill="url(#leafGradA)" fillOpacity="0.72" />
          <path d="M112 118C122 68 158 26 212 8C204 60 166 102 112 118Z" fill="url(#leafGradA)" fillOpacity="0.8" />
          <path d="M158 118C208 112 258 134 294 178C242 182 192 162 158 118Z" fill="url(#leafGradA)" fillOpacity="0.85" />
          <path d="M214 94C236 54 278 26 330 22C310 64 268 90 214 94Z" fill="url(#leafGradB)" fillOpacity="0.85" />
          <path d="M342 82C364 58 398 44 434 46C414 74 380 86 342 82Z" fill="url(#leafGradB)" fillOpacity="0.78" />
          <path d="M366 94C406 88 446 102 474 132C434 136 394 122 366 94Z" fill="url(#leafGradB)" fillOpacity="0.72" />
        </g>

        {/* Bottom-right olive branch */}
        <g>
          <g opacity="0.22">
            <path d="M1536 690C1470 590 1445 480 1465 360" stroke="#99AA8C" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M1480 570C1440 555 1412 522 1404 480C1442 490 1470 524 1480 570Z" fill="#B9C6AD" />
            <path d="M1462 490C1420 476 1392 444 1384 402C1422 412 1450 444 1462 490Z" fill="#B9C6AD" />
            <path d="M1458 415C1422 396 1398 364 1392 326C1426 338 1450 370 1458 415Z" fill="#C8D2BC" />
            <path d="M1488 530C1514 504 1528 470 1528 432C1500 456 1488 492 1488 530Z" fill="#C8D2BC" />
          </g>
          <path d="M1548 790C1465 718 1405 635 1372 520" stroke="#8FA182" strokeWidth="2" strokeLinecap="round" />
          <path d="M1422 645C1386 632 1352 608 1328 576" stroke="#99AA8C" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M1376 620C1356 618 1338 612 1322 602" stroke="#99AA8C" strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="1310" cy="566" r="8" fill="#E9DEC8" stroke="#D3C4A8" strokeWidth="1" />
          <circle cx="1342" cy="572" r="6.5" fill="#EDE4D2" stroke="#D3C4A8" strokeWidth="1" />
          <circle cx="1314" cy="602" r="7" fill="#E9DEC8" stroke="#D3C4A8" strokeWidth="1" />
          <path d="M1375 524C1358 484 1362 440 1384 402C1406 442 1402 486 1375 524Z" fill="url(#leafGradB)" fillOpacity="0.72" />
          <path d="M1402 588C1406 538 1432 496 1474 470C1476 518 1450 562 1402 588Z" fill="url(#leafGradA)" fillOpacity="0.82" />
          <path d="M1390 664C1338 672 1290 656 1252 620C1302 610 1352 624 1390 664Z" fill="url(#leafGradA)" fillOpacity="0.82" />
          <path d="M1446 668C1460 622 1494 586 1536 572C1528 618 1496 654 1446 668Z" fill="url(#leafGradA)" fillOpacity="0.82" />
          <path d="M1448 730C1398 742 1350 730 1312 698C1362 686 1410 698 1448 730Z" fill="url(#leafGradB)" fillOpacity="0.82" />
          <path d="M1508 776C1472 794 1432 792 1398 770C1434 752 1474 754 1508 776Z" fill="url(#leafGradB)" fillOpacity="0.75" />
        </g>
      </svg>

      <div className="nataj-splash-lockup">
        <div className="nataj-splash-mark">
          <NatajBrandMark size={160} />
        </div>

        <div className="nataj-splash-title-wrap">
          <svg
            className="nataj-splash-leaf"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
          >
            <path d="M4 22C8 12 16 6 25 4C23 14 16 21 4 22Z" fill="currentColor" fillOpacity="0.75" />
            <path d="M4 22C11 15 18 10 25 4" stroke="currentColor" strokeWidth="1" strokeOpacity="0.6" />
          </svg>
          <h1 className="nataj-splash-title">نتاج</h1>
        </div>

        <div className="nataj-splash-tagline-row">
          <span className="nataj-splash-line" aria-hidden="true" />
          <p className="nataj-splash-tagline">من ايدينا.. ليصلكم</p>
          <span className="nataj-splash-line" aria-hidden="true" />
        </div>

        <div className="nataj-splash-spinner-wrap" role="status" aria-live="polite">
          <svg
            className="nataj-spinner"
            width="48"
            height="48"
            viewBox="0 0 48 48"
            fill="none"
            aria-hidden="true"
          >
            <rect x="22" y="3" width="4" height="10" rx="2" fill="#3E4F37" fillOpacity="1" transform="rotate(0 24 24)" />
            <rect x="22" y="3" width="4" height="10" rx="2" fill="#3E4F37" fillOpacity="0.9" transform="rotate(36 24 24)" />
            <rect x="22" y="3" width="4" height="10" rx="2" fill="#465F48" fillOpacity="0.78" transform="rotate(72 24 24)" />
            <rect x="22" y="3" width="4" height="10" rx="2" fill="#55674D" fillOpacity="0.65" transform="rotate(108 24 24)" />
            <rect x="22" y="3" width="4" height="10" rx="2" fill="#6F8267" fillOpacity="0.52" transform="rotate(144 24 24)" />
            <rect x="22" y="3" width="4" height="10" rx="2" fill="#8FA182" fillOpacity="0.4" transform="rotate(180 24 24)" />
            <rect x="22" y="3" width="4" height="10" rx="2" fill="#9EB091" fillOpacity="0.3" transform="rotate(216 24 24)" />
            <rect x="22" y="3" width="4" height="10" rx="2" fill="#B4C2A6" fillOpacity="0.22" transform="rotate(252 24 24)" />
            <rect x="22" y="3" width="4" height="10" rx="2" fill="#C5C8B5" fillOpacity="0.16" transform="rotate(288 24 24)" />
            <rect x="22" y="3" width="4" height="10" rx="2" fill="#DCE3D2" fillOpacity="0.12" transform="rotate(324 24 24)" />
          </svg>
          <span>جاري التحميل...</span>
        </div>
      </div>
    </main>
  );
}
