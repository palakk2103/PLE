import axios from 'axios';
import { API_BASE_URL } from '../../../shared/utils/constants';

// Marketing-site forms are saved as support enquiries, so they reach the admin Support desk
export const sendEnquiry = (enquiry) => axios.post(`${API_BASE_URL}/support/contact`, enquiry);

export const enquiryError = (err) => err.response?.data?.message || 'Could not send. Please try again.';
