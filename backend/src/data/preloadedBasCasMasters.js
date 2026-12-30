/**
 * Preloaded CAS Category Hierarchy (Level 1 -> Level 2 -> Level 3)
 * Source: PLE_Preloaded_CAS_Category_List.pdf
 */
export const PRELOADED_CAS_TREE = [
  {
    name: 'Computers & Computing',
    children: [
      {
        name: 'Laptops',
        children: ['Gaming Laptops', 'Business Laptops', 'Consumer Laptops', 'Workstations', 'Chromebooks'],
      },
      {
        name: 'Desktop Computers',
        children: ['Gaming Desktops', 'Business Desktops', 'All-in-One PCs', 'Mini PCs', 'Workstations'],
      },
      {
        name: 'Computer Components',
        children: [
          'Processors (CPU)',
          'Graphics Cards (GPU)',
          'Motherboards',
          'RAM',
          'Internal Storage',
          'Power Supplies',
          'PC Cases',
          'Cooling',
          'Expansion Cards',
        ],
      },
      {
        name: 'PC Peripherals',
        children: ['Keyboards', 'Mice', 'Webcams', 'Mouse Pads', 'USB Hubs & Docks', 'KVM Switches'],
      },
      {
        name: 'Monitors',
        children: ['Gaming Monitors', 'Professional Monitors', 'Business Monitors', 'Portable Monitors'],
      },
      {
        name: 'Networking',
        children: ['Routers', 'Mesh Wi-Fi Systems', 'Network Switches', 'Access Points', 'Network Adapters', 'Modems'],
      },
      {
        name: 'Servers & Storage',
        children: ['Servers', 'NAS Devices', 'External Storage', 'Enterprise Storage', 'Server Components'],
      },
    ],
  },
  {
    name: 'Mobile Devices',
    children: [
      { name: 'Smartphones', children: ['Android Smartphones', 'iPhones', 'Feature Phones'] },
      { name: 'Tablets', children: ['Android Tablets', 'iPad', 'Windows Tablets', 'E-readers'] },
      { name: 'Wearables', children: ['Smartwatches', 'Fitness Bands', 'Smart Rings'] },
      {
        name: 'Mobile Accessories',
        children: ['Cases & Covers', 'Screen Protectors', 'Chargers', 'Cables', 'Power Banks', 'Stands & Holders'],
      },
    ],
  },
  {
    name: 'Audio & Video',
    children: [
      {
        name: 'Headphones & Earphones',
        children: ['Over-Ear Headphones', 'On-Ear Headphones', 'In-Ear Earphones', 'True Wireless Earbuds', 'Gaming Headsets'],
      },
      {
        name: 'Speakers',
        children: ['Bluetooth Speakers', 'Computer Speakers', 'Home Speakers', 'Party Speakers', 'Soundbars'],
      },
      {
        name: 'Audio Equipment',
        children: ['Amplifiers', 'Receivers', 'Microphones', 'Audio Interfaces', 'DACs', 'Mixers'],
      },
      {
        name: 'Cameras & Imaging',
        children: ['Digital Cameras', 'Action Cameras', 'Webcams', 'Lenses', 'Camera Accessories'],
      },
      {
        name: 'Televisions & Displays',
        children: ['LED TVs', 'OLED TVs', 'QLED TVs', 'Projectors', 'Streaming Devices'],
      },
    ],
  },
  {
    name: 'Gaming',
    children: [
      { name: 'Gaming Consoles', children: ['PlayStation', 'Xbox', 'Nintendo', 'Handheld Gaming Consoles'] },
      {
        name: 'Gaming Accessories',
        children: ['Controllers', 'Racing Wheels', 'Gaming Chairs', 'Gaming Desks', 'VR Headsets'],
      },
      {
        name: 'Gaming Components',
        children: ['Gaming Keyboards', 'Gaming Mice', 'Gaming Headsets', 'Capture Cards'],
      },
    ],
  },
  {
    name: 'Printers & Office Electronics',
    children: [
      {
        name: 'Printers',
        children: ['Inkjet Printers', 'Laser Printers', 'Thermal Printers', 'Multifunction Printers', 'Large-Format Printers'],
      },
      { name: 'Scanning & Document', children: ['Scanners', 'Document Cameras', 'Barcode Scanners'] },
      {
        name: 'Office Equipment',
        children: ['Projectors', 'UPS Systems', 'Shredders', 'Label Printers', 'Presentation Equipment'],
      },
    ],
  },
  {
    name: 'Power & Electrical',
    children: [
      { name: 'Power Backup', children: ['UPS', 'Inverters', 'Portable Power Stations', 'Batteries'] },
      {
        name: 'Charging & Power',
        children: ['Wall Chargers', 'Wireless Chargers', 'Power Strips', 'Surge Protectors', 'Charging Stations'],
      },
      {
        name: 'Cables & Connectivity',
        children: ['USB Cables', 'HDMI Cables', 'Display Cables', 'Ethernet Cables', 'Adapters & Converters'],
      },
    ],
  },
  {
    name: 'Smart Home & Security',
    children: [
      { name: 'Smart Home', children: ['Smart Lights', 'Smart Plugs', 'Smart Hubs', 'Smart Sensors', 'Smart Locks'] },
      {
        name: 'Security & Surveillance',
        children: ['CCTV Cameras', 'IP Cameras', 'Video Doorbells', 'DVRs & NVRs', 'Access Control'],
      },
      { name: 'Home Automation', children: ['Automation Controllers', 'Thermostats', 'Remote Controls'] },
    ],
  },
  {
    name: 'Home Appliances',
    children: [
      {
        name: 'Large Appliances',
        children: ['Refrigerators', 'Washing Machines', 'Air Conditioners', 'Dishwashers', 'Microwave Ovens'],
      },
      {
        name: 'Small Appliances',
        children: ['Vacuum Cleaners', 'Air Purifiers', 'Water Purifiers', 'Fans', 'Irons', 'Kitchen Appliances'],
      },
    ],
  },
  {
    name: 'Electronic Parts & Accessories',
    children: [
      {
        name: 'Electronic Components',
        children: ['Resistors', 'Capacitors', 'Diodes', 'Transistors', 'Integrated Circuits', 'Sensors', 'Relays'],
      },
      {
        name: 'Development Boards',
        children: ['Arduino Boards', 'Raspberry Pi Boards', 'Microcontrollers', 'Single-Board Computers'],
      },
      {
        name: 'Tools & Test Equipment',
        children: ['Multimeters', 'Soldering Equipment', 'Oscilloscopes', 'Power Supplies', 'Crimping Tools'],
      },
    ],
  },
];

/**
 * Preloaded LOA-Required Brands
 * Source: PLE_Preloaded_LOA_Brand_List.pdf
 */
export const PRELOADED_LOA_BRANDS = [
  // Smartphones & Tablets
  { name: 'Apple', countryOfOrigin: 'United States' },
  { name: 'Samsung', countryOfOrigin: 'South Korea' },
  { name: 'Google Pixel', countryOfOrigin: 'United States' },
  { name: 'OnePlus', countryOfOrigin: 'China' },
  { name: 'Xiaomi / Redmi', countryOfOrigin: 'China' },
  { name: 'OPPO', countryOfOrigin: 'China' },
  { name: 'Vivo', countryOfOrigin: 'China' },
  { name: 'Realme', countryOfOrigin: 'China' },
  { name: 'Motorola', countryOfOrigin: 'United States' },
  { name: 'Nothing', countryOfOrigin: 'United Kingdom' },
  { name: 'iQOO', countryOfOrigin: 'China' },
  { name: 'ASUS', countryOfOrigin: 'Taiwan' },
  { name: 'Lenovo', countryOfOrigin: 'China' },
  { name: 'Nokia / HMD', countryOfOrigin: 'Other' },
  // Laptops & Computers
  { name: 'Dell', countryOfOrigin: 'United States' },
  { name: 'HP', countryOfOrigin: 'United States' },
  { name: 'Acer', countryOfOrigin: 'Taiwan' },
  { name: 'MSI', countryOfOrigin: 'Taiwan' },
  { name: 'Apple (Mac)', countryOfOrigin: 'United States' },
  { name: 'Microsoft Surface', countryOfOrigin: 'United States' },
  { name: 'Razer', countryOfOrigin: 'United States' },
  { name: 'Gigabyte', countryOfOrigin: 'Taiwan' },
  { name: 'Alienware', countryOfOrigin: 'United States' },
  // PC Components
  { name: 'NVIDIA', countryOfOrigin: 'United States' },
  { name: 'AMD', countryOfOrigin: 'United States' },
  { name: 'Intel', countryOfOrigin: 'United States' },
  { name: 'Corsair', countryOfOrigin: 'United States' },
  { name: 'Kingston', countryOfOrigin: 'United States' },
  { name: 'Crucial', countryOfOrigin: 'United States' },
  { name: 'Western Digital', countryOfOrigin: 'United States' },
  { name: 'Seagate', countryOfOrigin: 'United States' },
  { name: 'SanDisk', countryOfOrigin: 'United States' },
  { name: 'ASUS ROG', countryOfOrigin: 'Taiwan' },
  { name: 'Gigabyte AORUS', countryOfOrigin: 'Taiwan' },
  { name: 'Zotac', countryOfOrigin: 'China' },
  { name: 'Sapphire', countryOfOrigin: 'China' },
  { name: 'ASRock', countryOfOrigin: 'Taiwan' },
  { name: 'G.Skill', countryOfOrigin: 'Taiwan' },
  { name: 'Cooler Master', countryOfOrigin: 'Taiwan' },
  { name: 'NZXT', countryOfOrigin: 'United States' },
  { name: 'Noctua', countryOfOrigin: 'Other' },
  // Audio & Accessories
  { name: 'Sony', countryOfOrigin: 'Japan' },
  { name: 'JBL', countryOfOrigin: 'United States' },
  { name: 'Bose', countryOfOrigin: 'United States' },
  { name: 'Sennheiser', countryOfOrigin: 'Germany' },
  { name: 'Marshall', countryOfOrigin: 'United Kingdom' },
  { name: 'Harman Kardon', countryOfOrigin: 'United States' },
  { name: 'Logitech', countryOfOrigin: 'Other' },
  { name: 'SteelSeries', countryOfOrigin: 'Other' },
  { name: 'HyperX', countryOfOrigin: 'United States' },
  { name: 'Skullcandy', countryOfOrigin: 'United States' },
  { name: 'boAt', countryOfOrigin: 'India' },
  { name: 'Noise', countryOfOrigin: 'India' },
  { name: 'Portronics', countryOfOrigin: 'India' },
  // TVs & Home Electronics
  { name: 'LG', countryOfOrigin: 'South Korea' },
  { name: 'Panasonic', countryOfOrigin: 'Japan' },
  { name: 'TCL', countryOfOrigin: 'China' },
  { name: 'Hisense', countryOfOrigin: 'China' },
  { name: 'Xiaomi', countryOfOrigin: 'China' },
  { name: 'Philips', countryOfOrigin: 'Netherlands' },
  { name: 'Haier', countryOfOrigin: 'China' },
  { name: 'Vu', countryOfOrigin: 'India' },
];
