import { z } from "zod";
import { APP_LIMITS } from "@/constants/limits";

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name is required").max(100),
    email: z.string().trim().email("Valid email address is required"),
    countryCode: z.literal("+91").default("+91"),
    mobileNumber: z
      .string()
      .trim()
      .regex(/^[0-9]{10}$/, "Enter a valid 10-digit mobile number (numbers only)"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(100),
    confirmPassword: z.string(),
    preferredLanguage: z.enum(["en", "ml", "hi", "ar"]),
    acceptTerms: z.literal(true, {
      errorMap: () => ({ message: "You must accept the Terms and Privacy Policy" }),
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required"),
  password: z.string().min(1, "Password is required"),
});

export const propertySchema = z.object({
  name: z.string().trim().min(2, "Property name is required").max(120),
  propertyType: z.enum([
    "house",
    "apartment",
    "villa",
    "office",
    "shop",
    "hostel",
    "warehouse",
    "rental_property",
    "holiday_home",
    "other",
  ]),
  ownerDisplayName: z.string().trim().min(1, "Display name is required").max(100),
  primaryCountryCode: z.literal("+91").default("+91"),
  primaryContactNumber: z
    .string()
    .trim()
    .regex(/^[0-9]{10}$/, "Enter a valid 10-digit mobile number (numbers only)")
    .optional()
    .or(z.literal("")),
  primaryEmail: z.string().trim().email().optional().or(z.literal("")),
  country: z.string().trim().min(2).max(80),
  state: z.string().trim().max(80).default(""),
  city: z.string().trim().max(80).default(""),
  addressLine: z.string().trim().max(250).optional().or(z.literal("")),
  postalCode: z.string().trim().max(20).optional().or(z.literal("")),
  preferredLanguage: z.enum(["en", "ml", "hi", "ar"]),
  timezone: z.string().min(2),
  welcomeMessage: z.string().trim().min(2).max(500),
  unavailableMessage: z.string().trim().min(2).max(500),
  deliveryInstructions: z.string().trim().max(500),
});

export const visitorEntrySchema = z.object({
  fullName: z.string().trim().min(1, "Please enter your name").max(100),
  countryCode: z.literal("+91").optional().default("+91"),
  mobileNumber: z
    .string()
    .trim()
    .regex(/^[0-9]{10}$/, "Enter numbers only (10 digits)")
    .optional()
    .or(z.literal("")),
  email: z.string().trim().email("Enter a valid email").optional().or(z.literal("")),
  purpose: z.enum([
    "personal_visit",
    "family_visit",
    "friend",
    "neighbour",
    "parcel_delivery",
    "food_delivery",
    "courier_delivery",
    "postal_delivery",
    "maintenance",
    "electrician",
    "plumber",
    "internet_technician",
    "sales_enquiry",
    "official_visit",
    "business_visit",
    "urgent_matter",
    "other",
  ]),
  purposeDescription: z.string().trim().max(500).optional().or(z.literal("")),
  privacyConsent: z.literal(true, {
    errorMap: () => ({ message: "Please accept the visitor privacy notice to continue" }),
  }),
});

export const messageSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(APP_LIMITS.MAX_TEXT_LENGTH, `Maximum ${APP_LIMITS.MAX_TEXT_LENGTH} characters`),
});

export const deliverySchema = z.object({
  deliveryType: z.enum(["parcel", "food", "courier", "grocery", "postal", "other"]),
  deliveryCompany: z.string().trim().max(100).optional().or(z.literal("")),
  trackingReference: z.string().trim().max(100).optional().or(z.literal("")),
  description: z.string().trim().max(500).optional().or(z.literal("")),
});

export const contactFormSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().min(10).max(3000),
});
