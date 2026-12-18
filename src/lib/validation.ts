export interface ValidationResult {
	ok: boolean;
	error?: string;
}

/**
 * Validates and normalizes WhatsApp / Mobile numbers.
 * - Accepts 10-digit Indian mobile numbers (must start with 6, 7, 8, or 9)
 * - Or international E.164 with explicit country code (+CC... 10 to 15 digits)
 * - Rejects dummy repeated-digit numbers (e.g. 9999999999, 0000000000) or sequential spam
 */
export function validatePhone(raw: string, defaultCountry = '91'): ValidationResult & { normalized: string } {
	const trimmed = raw.trim();
	const digits = trimmed.replace(/\D/g, '');

	if (!digits) {
		return { ok: false, error: 'Phone number is required.', normalized: '' };
	}
	if (/[a-zA-Z]/.test(trimmed)) {
		return { ok: false, error: 'Phone number cannot contain letters.', normalized: '' };
	}

	let normalized = digits;
	if (digits.length === 10) {
		if (!/^[6-9]\d{9}$/.test(digits)) {
			return {
				ok: false,
				error: 'Enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.',
				normalized: ''
			};
		}
		normalized = `${defaultCountry}${digits}`;
	} else if (digits.length === 11 && digits.startsWith('0')) {
		const local10 = digits.slice(1);
		if (!/^[6-9]\d{9}$/.test(local10)) {
			return {
				ok: false,
				error: 'Enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.',
				normalized: ''
			};
		}
		normalized = `${defaultCountry}${local10}`;
	} else if (digits.length === 12 && digits.startsWith('91')) {
		const local10 = digits.slice(2);
		if (!/^[6-9]\d{9}$/.test(local10)) {
			return {
				ok: false,
				error: 'Indian +91 number must have a valid 10-digit mobile starting with 6–9.',
				normalized: ''
			};
		}
		normalized = digits;
	} else if (digits.length < 10 || digits.length > 15) {
		return {
			ok: false,
			error: 'Phone number must be 10 digits (or 11–15 digits with country code).',
			normalized: ''
		};
	}

	// Reject all-identical local digits (e.g. 9999999999) or obvious sequences
	const localPart = normalized.slice(-10);
	if (/^(\d)\1{9}$/.test(localPart) || localPart === '1234567890' || localPart === '9876543210') {
		return {
			ok: false,
			error: 'Please enter a real active WhatsApp mobile number.',
			normalized: ''
		};
	}

	return { ok: true, normalized };
}

export interface PasswordCheck {
	ok: boolean;
	score: number; // 0..4
	error?: string;
	rules: {
		minLength: boolean;
		hasUpper: boolean;
		hasLower: boolean;
		hasDigit: boolean;
		hasSpecial: boolean;
	};
}

/**
 * Enforces strong password rules:
 * - At least 8 characters
 * - At least 1 uppercase letter, 1 lowercase letter, and 1 digit
 * - Special character recommended (counted in strength meter)
 */
export function validatePassword(password: string): PasswordCheck {
	const rules = {
		minLength: password.length >= 8,
		hasUpper: /[A-Z]/.test(password),
		hasLower: /[a-z]/.test(password),
		hasDigit: /\d/.test(password),
		hasSpecial: /[^A-Za-z0-9]/.test(password)
	};

	const score = [rules.minLength, rules.hasUpper, rules.hasLower, rules.hasDigit, rules.hasSpecial].filter(
		Boolean
	).length;

	if (!rules.minLength) {
		return { ok: false, score, rules, error: 'Password must be at least 8 characters long.' };
	}
	if (!rules.hasUpper) {
		return { ok: false, score, rules, error: 'Password must include at least 1 uppercase letter (A–Z).' };
	}
	if (!rules.hasLower) {
		return { ok: false, score, rules, error: 'Password must include at least 1 lowercase letter (a–z).' };
	}
	if (!rules.hasDigit) {
		return { ok: false, score, rules, error: 'Password must include at least 1 number (0–9).' };
	}

	return { ok: true, score, rules };
}

export function validateName(raw: string): ValidationResult & { cleaned: string } {
	const cleaned = raw.trim().replace(/\s+/g, ' ');
	if (cleaned.length < 2 || cleaned.length > 60) {
		return { ok: false, error: 'Full name must be between 2 and 60 characters.', cleaned };
	}
	if (!/^[a-zA-Z][a-zA-Z\s.'-]*$/.test(cleaned)) {
		return {
			ok: false,
			error: 'Name should contain only letters, spaces, dots, or hyphens.',
			cleaned
		};
	}
	return { ok: true, cleaned };
}

export function validateStartDate(dateIso: string): ValidationResult {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
		return { ok: false, error: 'Invalid date format (YYYY-MM-DD).' };
	}
	const today = new Date().toISOString().slice(0, 10);
	if (dateIso < today) {
		return { ok: false, error: 'Booking start date cannot be in the past.' };
	}
	const maxDate = new Date();
	maxDate.setDate(maxDate.getDate() + 90);
	if (dateIso > maxDate.toISOString().slice(0, 10)) {
		return { ok: false, error: 'Bookings can be made up to 90 days in advance.' };
	}
	return { ok: true };
}
