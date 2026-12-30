// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import "./SoulBoundCertificate.sol";
import "./QuadraticFunding.sol";

/**
 * @title CourseManagement
 * @dev A contract for managing courses, enrollment, and certificates.
 */
contract CourseManagement is QuadraticFunding, SoulBoundCertificate, EIP712 {
    // Counter for generating unique course IDs
    uint256 private _courseIdCounter;

    // Mapping of course IDs to courses
    mapping(uint256 => Course) public courses;
    mapping(address => mapping(uint256 => Status)) public studentStatus;

    // Earlier courses that a student must complete before enrolling
    uint256 public constant MAX_PREREQUISITES = 5;
    mapping(uint256 => uint256[]) private _prerequisites;
    // True from a revocation until the student accepts a new certificate
    mapping(address => mapping(uint256 => bool)) private _awaitingReplacement;

    // Certificate offers are tracked apart from the student status
    mapping(address => mapping(uint256 => Offer)) public certificateOffers;
    // Kept for every certificate ever issued, even after a revocation or a burn
    mapping(uint256 => CertificateRecord) public certificateRecords;

    // Quiz results are graded off-chain and accepted only when signed by this address
    address public quizSigner;
    mapping(address => mapping(uint256 => bool)) public quizPassed;
    mapping(address => mapping(uint256 => mapping(bytes32 => bool))) public usedAttempts;

    uint256 public constant PASSING_SCORE = 70;
    bytes32 private constant QUIZ_RESULT_TYPEHASH = keccak256(
        "QuizResult(address student,uint256 courseId,bytes32 version,bytes32 attempt,uint256 score,uint256 expiration)"
    );

    // Events
    event CourseAdded(uint256 indexed courseId, address indexed creator);
    event PrerequisitesUpdated(uint256 indexed courseId, uint256[] prerequisites);
    event CourseEnrolled(uint256 indexed courseId, address indexed student);
    event CourseDeactivated(uint256 courseId, address owner);
    event CourseActivated(uint256 courseId, address owner);
    event CertificateIssued(
        uint256 indexed tokenId,
        address indexed student,
        uint256 indexed courseId
    );
    event CertificateOffered(uint256 indexed courseId, address indexed student);
    event CertificateAccepted(
        uint256 indexed courseId,
        address indexed student,
        uint256 indexed tokenId
    );
    event CertificateDeclined(uint256 indexed courseId, address indexed student);
    event CertificateRevoked(
        uint256 indexed tokenId,
        uint256 indexed courseId,
        address indexed student,
        RevocationReason reason,
        uint256 date
    );
    event CoursePassed(uint256 indexed courseId, address indexed student);
    event QuizSignerUpdated(address indexed signer);
    event QuizPassed(
        uint256 indexed courseId,
        address indexed student,
        bytes32 indexed attempt,
        bytes32 version,
        uint256 score
    );

    // Modifiers
    modifier onlyCourseCreator(uint256 courseId) {
        require(
            courses[courseId].creator == msg.sender,
            "Invalid course creator"
        );
        _;
    }

    // Structure to represent a course
    struct Course {
        address creator; // Address of the course creator
        string encryptedContentHash; // IPFS hash of the encrypted course content (The course content will not be visible to public)
        string certificateMetadata; // Metadata for the course certificate
        uint256 registrationBaseFee; // Minimum DeLT tokens required for registration
        bool active; // Indicates if the course is active
    }

    // A graded quiz attempt. Version and attempt are the ones used by QuizIntegrity receipts
    struct QuizResult {
        address student;
        uint256 courseId;
        bytes32 version;
        bytes32 attempt;
        uint256 score; // Percentage from 0 to 100
        uint256 expiration; // Last valid block timestamp
    }

    // An enum to represent the student status related to each course
    enum Status {
        NULL,
        ENROLLED,
        PASSED,
        CERTIFIED
    }

    // An enum to represent the student's answer to a certificate offer
    enum Offer {
        NONE,
        PENDING,
        ACCEPTED,
        DECLINED
    }

    // A fixed list, so that no personal data can be written on-chain as a reason
    enum RevocationReason {
        NONE,
        ISSUED_BY_MISTAKE,
        INCORRECT_DETAILS,
        REQUIREMENTS_NOT_MET,
        REPLACED,
        OTHER
    }

    struct CertificateRecord {
        address student;
        uint256 courseId;
        uint256 revokedAt; // Block timestamp of the revocation, 0 while valid
        RevocationReason reason;
    }

    /**
     * @dev Constructor for the CourseManagement contract.
     * @param _delToken Address of the DeLT token contract.
     */
    constructor(address _delToken) QuadraticFunding(_delToken) EIP712("DeLP Quiz", "1") {
        // The constructor initializes the QuadraticFunding contract with the address of the DeLT token contract.
    }

    /**
     * @dev Function to add a new course.
     * @param encryptedContentHash IPFS hash of the encrypted course content.
     * @param registrationBaseFee Minimum DeLT tokens required for registration.
     * @param certificateMetadata Metadata for course certificates.
     */
    function addCourse(
        string memory encryptedContentHash,
        uint256 registrationBaseFee,
        string memory certificateMetadata
    ) external {
        require(
            registrationBaseFee > 0,
            "Registration fee must be greater than 0"
        );
        uint256 courseId = _courseIdCounter++;
    
        // Create a new course object.
        courses[courseId] = Course({
            creator: msg.sender,
            encryptedContentHash: encryptedContentHash,
            registrationBaseFee: registrationBaseFee,
            certificateMetadata: certificateMetadata,
            active: true
        });

        // Add this course to projects for quadratic funding
        addToMatchingProjects(courseId, registrationBaseFee);
        // Emit the CourseAdded event
        emit CourseAdded(courseId, msg.sender);
    }

    /**
     * @dev Function to replace the prerequisites of a course. An empty list removes them.
     * Students who are already enrolled are not affected.
     * @param courseId The ID of the course to update.
     * @param prerequisites IDs of earlier courses. A lower ID always exists and cannot create a loop.
     */
    function setPrerequisites(uint256 courseId, uint256[] calldata prerequisites)
        external
        onlyCourseCreator(courseId)
    {
        require(prerequisites.length <= MAX_PREREQUISITES, "Too many prerequisites");
        for (uint256 i = 0; i < prerequisites.length; i++) {
            require(prerequisites[i] < courseId, "Prerequisite must be an earlier course");
            for (uint256 j = 0; j < i; j++) {
                require(prerequisites[i] != prerequisites[j], "Duplicate prerequisite");
            }
        }
        _prerequisites[courseId] = prerequisites;
        emit PrerequisitesUpdated(courseId, prerequisites);
    }

    function getPrerequisites(uint256 courseId) external view returns (uint256[] memory) {
        return _prerequisites[courseId];
    }

    /**
     * @dev Whether a course counts as a completed prerequisite for a student.
     * A course with a revoked certificate counts again only after a new one is accepted.
     */
    function hasCompletedCourse(address student, uint256 courseId) public view returns (bool) {
        return studentStatus[student][courseId] >= Status.PASSED
            && !_awaitingReplacement[student][courseId];
    }

    /**
     * @dev Function to enroll in a course by paying the registration fee.
     * @param courseId The ID of the course to enroll in.
     * @param tokenAmount The amount of DeLT tokens to be used for enrollment.
     */
    function enrollInCourse(uint256 courseId, uint256 tokenAmount) external {
        require(courseId < _courseIdCounter, "Invalid Course ID");
        require(
            studentStatus[msg.sender][courseId] < Status.ENROLLED,
            "Student is already enrolled"
        );
        Course memory course = courses[courseId];
        uint256 courseFee = course.registrationBaseFee;
        require(course.active, "Course is not active");
        require(
            tokenAmount >= courseFee,
            "Insufficient Token Amount"
        );
        uint256[] memory prerequisites = _prerequisites[courseId];
        for (uint256 i = 0; i < prerequisites.length; i++) {
            require(hasCompletedCourse(msg.sender, prerequisites[i]), "Prerequisite not completed");
        }
        // The amount of token in input argument can be more than course fee
        // The course fee amount will be payed as fee to course creator
        // The remaining token amount will be added to the matching pool as a donation
        uint256 amountToPool = tokenAmount - courseFee;

        if (amountToPool > 0) {
            // Update matching pool
            increaseMatchingPool(amountToPool);
        }

        // Transfer the registration fee to the course creator
        bool transferSuccess = delToken.transferFrom(
            msg.sender,
            course.creator,
            courseFee
        );
        require(transferSuccess, "Token transfer failed");
            
        // Update the student's course status
        studentStatus[msg.sender][courseId] = Status.ENROLLED;
        // Add this enrollment to contributions of this course for quadratic funding
        addToContributions(courseId);
        // Emit the enrollment event
        emit CourseEnrolled(courseId, msg.sender);
    }

    // Function to toggle the active status of a course
    function toggleCourseStatus(uint256 courseId)
        external
        onlyCourseCreator(courseId)
    {
        Course storage course = courses[courseId];
        if (course.active) {
            course.active = false;
            emit CourseDeactivated(courseId, msg.sender);
        } else {
            course.active = true;
            emit CourseActivated(courseId, msg.sender);
        }
    }

    /**
     * @dev Function to update the encrypted content hash of a course.
     * @param courseId The ID of the course to update.
     * @param encryptedContentHash The new IPFS hash of the encrypted course content.
     */
    function updateCourseContent(uint256 courseId, string memory encryptedContentHash)
        external
        onlyCourseCreator(courseId)
    {
        // Store the IPFS hash of the encrypted course content
        courses[courseId].encryptedContentHash = encryptedContentHash;
    }

    // Future implementation:
    // Combining symmetric and asymmetric cryptographys!
    // This function will encrypt the secret key of symmetric encryption (k) by the sender's public key
    // Then will stored in the ipfs
    // The the sender will get able to decrypt the course content hash (stored in ipfs also)
    // Symmetric encryption (AES) will be handled off-chain because of k security
    function getCourseContentAccess(uint256 courseId) external view {
        require(
            studentStatus[msg.sender][courseId] > Status.NULL,
            "Invalid access"
        );
        require(courses[courseId].active, "Course is not active");
        // Rest of the code
    }

    /**
     * @dev Set the address whose signature is accepted on quiz results.
     * @param signer The address of the grading server key.
     */
    function setQuizSigner(address signer) external onlyOwner {
        require(signer != address(0), "Invalid quiz signer");
        quizSigner = signer;
        emit QuizSignerUpdated(signer);
    }

    /**
     * @dev Function for a student to record a passed quiz signed by the quiz signer.
     * @param result The graded attempt. Any changed field invalidates the signature.
     * @param signature The EIP-712 signature, bound to this chain and contract.
     */
    function recordQuizResult(QuizResult calldata result, bytes calldata signature) external {
        require(result.student == msg.sender, "Result belongs to another student");
        require(
            studentStatus[msg.sender][result.courseId] == Status.ENROLLED,
            "Student status must be enrolled"
        );
        require(block.timestamp <= result.expiration, "Quiz result expired");
        require(
            result.score >= PASSING_SCORE && result.score <= 100,
            "Score must be between 70 and 100"
        );
        require(
            !usedAttempts[msg.sender][result.courseId][result.attempt],
            "Quiz attempt already used"
        );
        bytes32 digest = _hashTypedDataV4(
            keccak256(
                abi.encode(
                    QUIZ_RESULT_TYPEHASH,
                    result.student,
                    result.courseId,
                    result.version,
                    result.attempt,
                    result.score,
                    result.expiration
                )
            )
        );
        require(ECDSA.recover(digest, signature) == quizSigner, "Invalid quiz signature");

        usedAttempts[msg.sender][result.courseId][result.attempt] = true;
        quizPassed[msg.sender][result.courseId] = true;
        emit QuizPassed(result.courseId, msg.sender, result.attempt, result.version, result.score);
    }

    /**
     * @dev Function to mark a course as passed by a student who has recorded a passed quiz.
     * @param courseId The ID of the course to mark as passed.
     * @param student The address of the student.
     */
    function updatePassedCourses(uint256 courseId, address student)
        external
        onlyCourseCreator(courseId)
    {
        require(
            studentStatus[student][courseId] == Status.ENROLLED,
            "Student status must be enrolled"
        );
        require(quizPassed[student][courseId], "Student has not passed the quiz");
        // Indicates that the course creator logically signs the certificate issuance
        studentStatus[student][courseId] = Status.PASSED;
        emit CoursePassed(courseId, student);
    }

    /**
     * @dev Function to offer a certificate for a passed course that only course creator can call.
     * No token exists until the student accepts. A declined offer can be made again.
     * @param courseId The ID of the course for which the certificate is offered.
     * @param student The address of the student to offer the certificate to.
     */
    function issueCertificate(uint256 courseId, address student)
        external
        onlyCourseCreator(courseId)
    {
        require(
            studentStatus[student][courseId] == Status.PASSED,
            "Student status must be passed"
        );
        require(
            certificateOffers[student][courseId] != Offer.PENDING,
            "Certificate offer already pending"
        );
        certificateOffers[student][courseId] = Offer.PENDING;
        emit CertificateOffered(courseId, student);
    }

    /**
     * @dev Function for a student to accept a pending certificate offer.
     * @param courseId The ID of the course for which the certificate was offered.
     */
    function acceptCertificate(uint256 courseId) external {
        _acceptCertificate(courseId);
    }

    /**
     * @dev Same as acceptCertificate. It needs a pending offer too, so it cannot bypass a refusal.
     * @param courseId The ID of the course for which the certificate is requested.
     */
    function getCertificate(uint256 courseId) external {
        _acceptCertificate(courseId);
    }

    /**
     * @dev Function for a student to decline a pending certificate offer.
     * @param courseId The ID of the course for which the certificate was offered.
     */
    function declineCertificate(uint256 courseId) external {
        require(
            certificateOffers[msg.sender][courseId] == Offer.PENDING,
            "No pending certificate offer"
        );
        certificateOffers[msg.sender][courseId] = Offer.DECLINED;
        emit CertificateDeclined(courseId, msg.sender);
    }

    // The only place where a certificate is minted. The caller is always the student.
    function _acceptCertificate(uint256 courseId) private {
        require(
            studentStatus[msg.sender][courseId] == Status.PASSED,
            "Student status must be passed"
        );
        require(
            certificateOffers[msg.sender][courseId] == Offer.PENDING,
            "No pending certificate offer"
        );
        // Update the state before minting, because minting calls the receiver when it is a contract
        certificateOffers[msg.sender][courseId] = Offer.ACCEPTED;
        studentStatus[msg.sender][courseId] = Status.CERTIFIED;
        _awaitingReplacement[msg.sender][courseId] = false;
        uint256 tokenId = uint256(
            keccak256(abi.encodePacked(msg.sender, courseId, block.timestamp))
        );
        // A record must never be replaced, because it may hold a revocation
        require(certificateRecords[tokenId].student == address(0), "Certificate ID already used");
        certificateRecords[tokenId].student = msg.sender;
        certificateRecords[tokenId].courseId = courseId;
        _latestCertificate[courseId][msg.sender] = tokenId;
        bool mintSuccess = mint(msg.sender, tokenId, courses[courseId].certificateMetadata);
        require(mintSuccess, "Token mint failed");
        emit CertificateAccepted(courseId, msg.sender, tokenId);
        emit CertificateIssued(tokenId, msg.sender, courseId);
    }

    /**
     * @dev Function to revoke a certificate that only the creator of its course can call.
     * The token and its history stay. The student returns to PASSED, so a new offer can be made.
     * @param tokenId The ID of the certificate to revoke.
     * @param reason One of the listed reasons.
     */
    function revokeCertificate(uint256 tokenId, RevocationReason reason) external {
        CertificateRecord storage record = certificateRecords[tokenId];
        address student = record.student;
        uint256 courseId = record.courseId;
        require(student != address(0), "Unknown certificate");
        require(courses[courseId].creator == msg.sender, "Invalid course creator");
        require(record.revokedAt == 0, "Certificate already revoked");
        require(reason != RevocationReason.NONE, "Revocation reason required");

        record.revokedAt = block.timestamp;
        record.reason = reason;
        studentStatus[student][courseId] = Status.PASSED;
        certificateOffers[student][courseId] = Offer.NONE;
        _awaitingReplacement[student][courseId] = true;
        emit CertificateRevoked(tokenId, courseId, student, reason, block.timestamp);
    }

    // Sponsors fund whole awards for a specific course, separately from matching funds.
    uint256 public constant REWARD_AMOUNT = 1 ether; // DeLT has 18 decimals
    mapping(uint256 => mapping(address => uint256)) private _latestCertificate;
    mapping(uint256 => mapping(address => bool)) public rewardClaimed;
    mapping(uint256 => mapping(address => uint8)) public ratings;

    struct CourseStats {
        uint256 rewardPool;
        uint256 ratingTotal;
        uint256 ratingCount;
    }
    mapping(uint256 => CourseStats) public courseStats;

    event RewardsFunded(uint256 indexed courseId, address indexed sponsor, uint256 amount);
    event RewardClaimed(uint256 indexed courseId, address indexed student, uint256 amount);
    event CourseRated(uint256 indexed courseId, address indexed student, uint8 stars);

    function hasValidCertificate(uint256 courseId, address student) public view returns (bool) {
        // Burning removes ownership, while revocation changes the course status.
        return studentStatus[student][courseId] == Status.CERTIFIED
            && _ownerOf(_latestCertificate[courseId][student]) == student;
    }

    function fundRewards(uint256 courseId, uint256 amount) external {
        require(courseId < _courseIdCounter, "Invalid Course ID");
        require(amount > 0 && amount % REWARD_AMOUNT == 0, "Fund whole rewards");
        require(delToken.transferFrom(msg.sender, address(this), amount), "Funding failed");
        courseStats[courseId].rewardPool += amount;
        emit RewardsFunded(courseId, msg.sender, amount);
    }

    function claimReward(uint256 courseId) external {
        require(hasValidCertificate(courseId, msg.sender), "Valid certificate required");
        require(!rewardClaimed[courseId][msg.sender], "Already claimed");
        CourseStats storage stats = courseStats[courseId];
        require(stats.rewardPool >= REWARD_AMOUNT, "Reward pool empty");
        rewardClaimed[courseId][msg.sender] = true;
        stats.rewardPool -= REWARD_AMOUNT;
        require(delToken.transfer(msg.sender, REWARD_AMOUNT), "Reward transfer failed");
        emit RewardClaimed(courseId, msg.sender, REWARD_AMOUNT);
    }

    function rateCourse(uint256 courseId, uint8 stars) external {
        require(hasValidCertificate(courseId, msg.sender), "Valid certificate required");
        require(stars >= 1 && stars <= 5, "Rate from 1 to 5");
        require(ratings[courseId][msg.sender] == 0, "Already rated");
        ratings[courseId][msg.sender] = stars;
        CourseStats storage stats = courseStats[courseId];
        stats.ratingTotal += stars;
        stats.ratingCount++;
        emit CourseRated(courseId, msg.sender, stars);
    }

    function getCoursesCount() public view returns (uint256) {
        return _courseIdCounter;
    }
}
